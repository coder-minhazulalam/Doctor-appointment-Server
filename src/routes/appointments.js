const express = require('express')
const router = express.Router()
const { ObjectId } = require('mongodb')
const { getDB } = require('../config/db')
const verifyJWT = require('../middleware/verifyJWT')
const verifyRole = require('../middleware/verifyRole')

// patient books appointment
router.post('/', verifyJWT, verifyRole('patient'), async (req, res) => {
  try {
    const db = getDB()
    const { doctorId, appointmentDate, appointmentTime, symptoms } = req.body
    if (!doctorId || !appointmentDate || !appointmentTime) {
      return res.status(400).json({ message: 'Doctor, date and time are required' })
    }

    const doctor = await db.collection('doctors').findOne({ _id: new ObjectId(doctorId) })
    if (!doctor || doctor.verificationStatus === 'rejected') {
      return res.status(404).json({ message: 'Doctor not found or unavailable' })
    }

    const existingBooking = await db.collection('appointments').findOne({
      doctorId,
      appointmentDate,
      appointmentTime,
      appointmentStatus: { $nin: ['cancelled', 'declined'] }
    })
    if (existingBooking) {
      return res.status(409).json({ message: 'This time slot is already booked' })
    }

    const result = await db.collection('appointments').insertOne({
      patientId: req.user.id,
      patientEmail: req.user.email,
      doctorId,
      appointmentDate,
      appointmentTime,
      symptoms: typeof symptoms === 'string' ? symptoms.trim() : '',
      appointmentStatus: 'pending',
      paymentStatus: 'unpaid',
      createdAt: new Date(),
      updatedAt: new Date()
    })
    res.status(201).json({ message: 'Appointment booked', id: result.insertedId })
  } catch (err) {
    if (err instanceof SyntaxError || err.name === 'BSONError') {
      return res.status(400).json({ message: 'Invalid doctor id' })
    }
    res.status(500).json({ message: 'Could not create appointment' })
  }
})

// patient: get own appointments
router.get('/my', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  const appointments = await db.collection('appointments')
    .find({ patientId: req.user.id })
    .sort({ createdAt: -1 })
    .toArray()
  res.json(appointments)
})

// doctor: get appointments for them
router.get('/doctor', verifyJWT, verifyRole('doctor'), async (req, res) => {
  const db = getDB()
  const doctor = await db.collection('doctors').findOne({ userId: req.user.id })
  if (!doctor) return res.status(404).json({ message: 'Doctor profile not found' })

  const appointments = await db.collection('appointments')
    .find({ doctorId: doctor._id.toString() })
    .sort({ appointmentDate: 1 })
    .toArray()
  res.json(appointments)
})

// doctor: dashboard stats (total patients, todays appointments, reviews received)
router.get('/doctor/stats', verifyJWT, verifyRole('doctor'), async (req, res) => {
  const db = getDB()
  const doctor = await db.collection('doctors').findOne({ userId: req.user.id })
  if (!doctor) return res.status(404).json({ message: 'Doctor profile not found' })

  const doctorId = doctor._id.toString()
  const today = new Date().toISOString().slice(0, 10)

  const [totalPatients, todaysAppointments, reviewsReceived] = await Promise.all([
    db.collection('appointments').distinct('patientId', { doctorId }).then(list => list.length),
    db.collection('appointments').countDocuments({ doctorId, appointmentDate: today }),
    db.collection('reviews').countDocuments({ doctorId })
  ])

  res.json({ totalPatients, todaysAppointments, reviewsReceived })
})

// doctor: update appointment status
router.patch('/:id/status', verifyJWT, verifyRole('doctor'), async (req, res) => {
  const db = getDB()
  const { appointmentStatus } = req.body
  const allowedStatuses = ['approved', 'declined', 'completed', 'cancelled']
  if (!allowedStatuses.includes(appointmentStatus)) {
    return res.status(400).json({ message: 'Invalid appointment status' })
  }
  const doctor = await db.collection('doctors').findOne({ userId: req.user.id })
  if (!doctor) return res.status(404).json({ message: 'Doctor profile not found' })
  await db.collection('appointments').updateOne(
    { _id: new ObjectId(req.params.id), doctorId: doctor._id.toString() },
    { $set: { appointmentStatus, updatedAt: new Date() } }
  )
  res.json({ message: 'Status updated' })
})

// patient: cancel appointment
router.patch('/:id/cancel', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  await db.collection('appointments').updateOne(
    { _id: new ObjectId(req.params.id), patientId: req.user.id },
    { $set: { appointmentStatus: 'cancelled' } }
  )
  res.json({ message: 'Appointment cancelled' })
})

// patient: reschedule a pending appointment
router.patch('/:id/reschedule', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  const { appointmentDate, appointmentTime } = req.body
  if (!appointmentDate || !appointmentTime) {
    return res.status(400).json({ message: 'New date and time slot are required' })
  }
  const result = await db.collection('appointments').updateOne(
    { _id: new ObjectId(req.params.id), patientId: req.user.id, appointmentStatus: 'pending' },
    { $set: { appointmentDate, appointmentTime } }
  )
  if (result.matchedCount === 0) {
    return res.status(404).json({ message: 'Pending appointment not found' })
  }
  res.json({ message: 'Appointment rescheduled' })
})

// patient: favorite doctors (most booked)
router.get('/my/favorites', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  const favorites = await db.collection('appointments').aggregate([
    { $match: { patientId: req.user.id } },
    { $group: { _id: '$doctorId', visits: { $sum: 1 } } },
    { $sort: { visits: -1 } },
    { $limit: 3 },
    {
      $addFields: {
        doctorObjectId: {
          $cond: [
            { $eq: [{ $type: '$_id' }, 'objectId'] },
            '$_id',
            { $convert: { input: '$_id', to: 'objectId', onError: null, onNull: null } }
          ]
        }
      }
    },
    {
      $lookup: {
        from: 'doctors',
        localField: 'doctorObjectId',
        foreignField: '_id',
        as: 'doctor'
      }
    },
    { $unwind: { path: '$doctor', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        visits: 1,
        name: { $ifNull: ['$doctor.doctorName', 'Your doctor'] },
        specialization: '$doctor.specialization'
      }
    }
  ]).toArray()
  res.json(favorites)
})

module.exports = router
