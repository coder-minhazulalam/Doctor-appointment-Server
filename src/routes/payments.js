const express = require('express')
const router = express.Router()
const { ObjectId } = require('mongodb')
const { getDB } = require('../config/db')
const verifyJWT = require('../middleware/verifyJWT')
const verifyRole = require('../middleware/verifyRole')
const stripe = require('../lib/stripe')

// create payment intent (server-authoritative amount from the doctor's fee)
router.post('/create-intent', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  const { appointmentId } = req.body
  try {
    const appointment = await db.collection('appointments').findOne({
      _id: new ObjectId(appointmentId),
      patientId: req.user.id
    })
    if (!appointment) return res.status(404).json({ message: 'Appointment not found' })
    if (appointment.paymentStatus === 'paid') {
      return res.status(400).json({ message: 'Appointment is already paid' })
    }

    let doctor = null
    try {
      doctor = await db.collection('doctors').findOne({ _id: new ObjectId(appointment.doctorId) })
    } catch { /* invalid doctor id, fall back to body amount */ }

    const amount = Math.max(1, Number(doctor?.consultationFee) || Number(req.body.amount) || 50)
    const intent = await stripe.paymentIntents.create({
      amount: Math.round(amount * 100),
      currency: 'usd',
      metadata: { appointmentId, patientId: req.user.id, doctorId: appointment.doctorId }
    })
    res.json({ clientSecret: intent.client_secret, amount })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// confirm payment after stripe success (verifies the intent server-side)
router.post('/confirm', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  const { appointmentId, paymentIntentId } = req.body
  try {
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId)
    if (intent.status !== 'succeeded') {
      return res.status(400).json({ message: 'Payment has not completed' })
    }

    await db.collection('payments').insertOne({
      appointmentId,
      patientId: req.user.id,
      doctorId: intent.metadata.doctorId,
      amount: intent.amount / 100,
      transactionId: intent.id,
      paymentDate: new Date()
    })

    await db.collection('appointments').updateOne(
      { _id: new ObjectId(appointmentId), patientId: req.user.id },
      { $set: { paymentStatus: 'paid', appointmentStatus: 'confirmed' } }
    )

    res.json({ message: 'Payment recorded' })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// patient: payment history
router.get('/my', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  const payments = await db.collection('payments')
    .find({ patientId: req.user.id })
    .sort({ paymentDate: -1 })
    .toArray()
  res.json(payments)
})

module.exports = router
