const express = require('express')
const router = express.Router()
const { ObjectId } = require('mongodb')
const { getDB } = require('../config/db')
const verifyJWT = require('../middleware/verifyJWT')
const verifyRole = require('../middleware/verifyRole')

router.use(verifyJWT, verifyRole('admin'))

// overview stats
router.get('/stats', async (req, res) => {
  const db = getDB()
  const [users, doctors, appointments, payments] = await Promise.all([
    db.collection('users').countDocuments(),
    db.collection('doctors').countDocuments({ verificationStatus: 'verified' }),
    db.collection('appointments').countDocuments(),
    db.collection('payments').aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]).toArray()
  ])
  res.json({
    totalUsers: users,
    totalDoctors: doctors,
    totalAppointments: appointments,
    totalRevenue: payments[0]?.total || 0
  })
})

// users management
router.get('/users', async (req, res) => {
  const db = getDB()
  const users = await db.collection('users').find({}, { projection: { password: 0 } }).toArray()
  res.json(users)
})

router.patch('/users/:id/status', async (req, res) => {
  const db = getDB()
  const { status } = req.body
  if (!['active', 'blocked'].includes(status)) {
    return res.status(400).json({ message: 'Status must be active or blocked' })
  }
  if (req.params.id === req.user.id) {
    return res.status(400).json({ message: 'You cannot block your own admin account' })
  }
  const result = await db.collection('users').updateOne(
    { _id: new ObjectId(req.params.id) },
    { $set: { status, updatedAt: new Date() } }
  )
  if (!result.matchedCount) return res.status(404).json({ message: 'User not found' })
  res.json({ message: 'User status updated' })
})

router.patch('/users/:id/role', async (req, res) => {
  const db = getDB()
  const { role } = req.body
  if (!['patient', 'doctor', 'admin'].includes(role)) {
    return res.status(400).json({ message: 'Invalid role' })
  }
  const userId = req.params.id
  if (userId === req.user.id) return res.status(400).json({ message: 'You cannot change your own admin role' })
  const result = await db.collection('users').updateOne(
    { _id: new ObjectId(userId) },
    { $set: { role, updatedAt: new Date() } }
  )
  if (!result.matchedCount) return res.status(404).json({ message: 'User not found' })
  if (role === 'doctor') {
    const exists = await db.collection('doctors').findOne({ userId })
    if (!exists) {
      const user = await db.collection('users').findOne({ _id: new ObjectId(userId) })
      await db.collection('doctors').insertOne({
        doctorName: user.name, specialization: 'General Practice', hospitalName: '',
        qualifications: '', experience: 0, consultationFee: 0, profileImage: user.photo || '',
        availableDays: [], availableSlots: [], verificationStatus: 'pending',
        averageRating: 0, reviewCount: 0, userId, createdAt: new Date()
      })
    }
  }
  res.json({ message: 'Role updated' })
})

router.delete('/users/:id', async (req, res) => {
  const db = getDB()
  await db.collection('users').deleteOne({ _id: new ObjectId(req.params.id) })
  res.json({ message: 'User deleted' })
})

// doctors management
router.get('/doctors', async (req, res) => {
  const db = getDB()
  const doctors = await db.collection('doctors').find().toArray()
  res.json(doctors)
})

router.patch('/doctors/:id/verify', async (req, res) => {
  const db = getDB()
  const { verificationStatus } = req.body
  if (!['pending', 'verified', 'rejected'].includes(verificationStatus)) {
    return res.status(400).json({ message: 'Invalid verification status' })
  }
  const result = await db.collection('doctors').updateOne(
    { _id: new ObjectId(req.params.id) },
    { $set: { verificationStatus, updatedAt: new Date() } }
  )
  if (!result.matchedCount) return res.status(404).json({ message: 'Doctor not found' })
  res.json({ message: 'Doctor verification updated' })
})

// appointments monitor
router.get('/appointments', async (req, res) => {
  const db = getDB()
  const appointments = await db.collection('appointments').find().sort({ createdAt: -1 }).toArray()
  res.json(appointments)
})

// payments
router.get('/payments', async (req, res) => {
  const db = getDB()
  const payments = await db.collection('payments').find().sort({ paymentDate: -1 }).toArray()
  res.json(payments)
})

// analytics for recharts
router.get('/analytics', async (req, res) => {
  const db = getDB()
  const [bySpecialization, monthlyRevenue, appointmentStatus, topDoctors, totals] = await Promise.all([
    db.collection('doctors').aggregate([
      { $match: { verificationStatus: 'verified' } },
      { $group: { _id: '$specialization', count: { $sum: 1 } } },
      { $project: { name: '$_id', count: 1, _id: 0 } }
    ]).toArray(),
    db.collection('payments').aggregate([
      {
        $addFields: {
          paidAt: {
            $cond: [
              { $eq: [{ $type: '$paymentDate' }, 'date'] },
              '$paymentDate',
              { $toDate: '$paymentDate' }
            ]
          }
        }
      },
      { $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$paidAt' } },
        revenue: { $sum: '$amount' }
      }},
      { $sort: { _id: 1 } },
      { $project: { month: '$_id', revenue: 1, _id: 0 } }
    ]).toArray(),
    db.collection('appointments').aggregate([
      { $group: { _id: '$appointmentStatus', count: { $sum: 1 } } },
      { $project: { name: { $ifNull: ['$_id', 'pending'] }, count: 1, _id: 0 } }
    ]).toArray(),
    db.collection('doctors').aggregate([
      { $match: { verificationStatus: 'verified', averageRating: { $gt: 0 } } },
      { $sort: { averageRating: -1, reviewCount: -1 } },
      { $limit: 6 },
      { $project: { _id: 0, name: '$doctorName', rating: '$averageRating', reviews: '$reviewCount', specialization: 1 } }
    ]).toArray(),
    Promise.all([
      db.collection('users').countDocuments(),
      db.collection('doctors').countDocuments({ verificationStatus: 'verified' }),
      db.collection('appointments').countDocuments(),
      db.collection('payments').aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]).toArray()
    ]).then(([users, doctors, appointments, payments]) => ({
      users,
      doctors,
      appointments,
      revenue: payments[0]?.total || 0
    }))
  ])
  res.json({ bySpecialization, monthlyRevenue, appointmentStatus, topDoctors, totals })
})

module.exports = router
