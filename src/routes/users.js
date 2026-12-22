const express = require('express')
const router = express.Router()
const { getDB } = require('../config/db')
const verifyJWT = require('../middleware/verifyJWT')

router.get('/profile', verifyJWT, async (req, res) => {
  const db = getDB()
  const user = await db.collection('users').findOne(
    { email: req.user.email },
    { projection: { password: 0 } }
  )
  res.json(user)
})

router.put('/profile', verifyJWT, async (req, res) => {
  const db = getDB()
  const { name, photo, phone, gender } = req.body
  await db.collection('users').updateOne(
    { email: req.user.email },
    { $set: { name, photo, phone, gender } }
  )
  res.json({ message: 'Profile updated' })
})

router.get('/check-role', verifyJWT, async (req, res) => {
  res.json({ role: req.user.role, email: req.user.email })
})

module.exports = router
