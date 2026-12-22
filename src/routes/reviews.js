const express = require('express')
const router = express.Router()
const { ObjectId } = require('mongodb')
const { getDB } = require('../config/db')
const verifyJWT = require('../middleware/verifyJWT')
const verifyRole = require('../middleware/verifyRole')

// helper: recompute a doctor's average rating after a review change
async function recomputeDoctorRating(db, doctorId) {
  const allReviews = await db.collection('reviews').find({ doctorId }).toArray()
  const avg = allReviews.length
    ? allReviews.reduce((s, r) => s + r.rating, 0) / allReviews.length
    : 0
  await db.collection('doctors').updateOne(
    { _id: new ObjectId(doctorId) },
    { $set: { averageRating: parseFloat(avg.toFixed(1)), reviewCount: allReviews.length } }
  )
}

// public: latest high-rating reviews for the home page
router.get('/latest', async (req, res) => {
  const db = getDB()
  const reviews = await db.collection('reviews')
    .find({ rating: { $gte: 4 } })
    .sort({ createdAt: -1 })
    .limit(3)
    .toArray()
  res.json(reviews)
})

router.get('/doctor/:doctorId', async (req, res) => {
  const db = getDB()
  const reviews = await db.collection('reviews')
    .find({ doctorId: req.params.doctorId })
    .sort({ createdAt: -1 })
    .toArray()
  res.json(reviews)
})

router.get('/my', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  const reviews = await db.collection('reviews').find({ patientId: req.user.id }).toArray()
  res.json(reviews)
})

router.post('/', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  const { doctorId, rating, reviewText } = req.body
  await db.collection('reviews').insertOne({
    patientId: req.user.id,
    patientEmail: req.user.email,
    doctorId,
    rating: Number(rating),
    reviewText,
    createdAt: new Date()
  })

  // update doctor average rating
  await recomputeDoctorRating(db, doctorId)

  res.status(201).json({ message: 'Review added' })
})

// patient: update own review
router.put('/:id', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  const { rating, reviewText } = req.body
  if (!rating || !reviewText) {
    return res.status(400).json({ message: 'Rating and review text are required' })
  }

  const existing = await db.collection('reviews').findOne({
    _id: new ObjectId(req.params.id),
    patientId: req.user.id
  })
  if (!existing) return res.status(404).json({ message: 'Review not found' })

  await db.collection('reviews').updateOne(
    { _id: existing._id },
    { $set: { rating: Number(rating), reviewText, createdAt: new Date() } }
  )

  await recomputeDoctorRating(db, existing.doctorId)
  res.json({ message: 'Review updated' })
})

router.delete('/:id', verifyJWT, verifyRole('patient'), async (req, res) => {
  const db = getDB()
  await db.collection('reviews').deleteOne({
    _id: new ObjectId(req.params.id),
    patientId: req.user.id
  })
  res.json({ message: 'Review deleted' })
})

module.exports = router
