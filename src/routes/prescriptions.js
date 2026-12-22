const express = require('express')
const router = express.Router()
const { ObjectId } = require('mongodb')
const { getDB } = require('../config/db')
const verifyJWT = require('../middleware/verifyJWT')
const verifyRole = require('../middleware/verifyRole')

// doctor creates prescription
router.post('/', verifyJWT, verifyRole('doctor'), async (req, res) => {
  const db = getDB()
  const { patientId, appointmentId, diagnosis, medications, notes } = req.body
  const result = await db.collection('prescriptions').insertOne({
    doctorId: req.user.id,
    patientId,
    appointmentId,
    diagnosis,
    medications: medications || [],
    notes: notes || '',
    createdAt: new Date()
  })
  res.status(201).json({ message: 'Prescription created', id: result.insertedId })
})

// doctor: get prescriptions they wrote
router.get('/doctor', verifyJWT, verifyRole('doctor'), async (req, res) => {
  const db = getDB()
  const prescriptions = await db.collection('prescriptions')
    .find({ doctorId: req.user.id })
    .sort({ createdAt: -1 })
    .toArray()
  res.json(prescriptions)
})

// patient: get their prescriptions
router.get('/patient', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  const prescriptions = await db.collection('prescriptions')
    .find({ patientId: req.user.id })
    .sort({ createdAt: -1 })
    .toArray()
  res.json(prescriptions)
})

router.put('/:id', verifyJWT, verifyRole('doctor'), async (req, res) => {
  const db = getDB()
  const { diagnosis, medications, notes } = req.body
  await db.collection('prescriptions').updateOne(
    { _id: new ObjectId(req.params.id), doctorId: req.user.id },
    { $set: { diagnosis, medications, notes } }
  )
  res.json({ message: 'Prescription updated' })
})

module.exports = router
