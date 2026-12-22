const express = require('express')
const router = express.Router()
const jwt = require('jsonwebtoken')
const bcrypt = require('bcryptjs')
const https = require('https')
const { getDB } = require('../config/db')

const isProd = process.env.NODE_ENV === 'production'

const signToken = (user) => jwt.sign(
  { id: user._id, email: user.email, role: user.role },
  process.env.JWT_SECRET,
  { expiresIn: '7d' }
)

const cookieOpts = {
  httpOnly: true,
  secure: isProd,
  sameSite: isProd ? 'none' : 'lax',
}

const verifyGoogleToken = (idToken) => new Promise((resolve, reject) => {
  https.get(`https://oauth2.googleapis.com/tokeninfo?id_token=${idToken}`, (res) => {
    let data = ''
    res.on('data', chunk => data += chunk)
    res.on('end', () => {
      try {
        const payload = JSON.parse(data)
        if (payload.error) reject(new Error(payload.error_description || 'Invalid token'))
        else resolve(payload)
      } catch { reject(new Error('Invalid token')) }
    })
  }).on('error', reject)
})

router.post('/register', async (req, res) => {
  try {
    const db = getDB()
    const { name, email, password, photo, role, specialization, hospitalName } = req.body
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
    if (!name?.trim() || !normalizedEmail || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ message: 'Name, valid email and password of at least 6 characters are required' })
    }
    const existing = await db.collection('users').findOne({ email: normalizedEmail })
    if (existing) return res.status(400).json({ message: 'Email already exists' })

    const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase()
    const assignedRole = normalizedEmail === configuredAdminEmail
      ? 'admin'
      : role === 'doctor' ? 'doctor' : 'patient'
    const hashed = await bcrypt.hash(password, 10)
    const result = await db.collection('users').insertOne({
      name: name.trim(), email: normalizedEmail, password: hashed, photo: photo || '',
      role: assignedRole, status: 'active', createdAt: new Date()
    })

    if (assignedRole === 'doctor') {
      await db.collection('doctors').insertOne({
        doctorName: name, specialization: specialization || 'General Practice',
        hospitalName: hospitalName || '', qualifications: '', experience: 0,
        consultationFee: 0, profileImage: photo || '', availableDays: [],
        availableSlots: [], verificationStatus: 'pending', averageRating: 0,
        reviewCount: 0, userId: result.insertedId.toString(), createdAt: new Date()
      })
    }

    const user = { _id: result.insertedId, email, role: assignedRole }
    const token = signToken(user)
    res.cookie('token', token, cookieOpts)
    res.status(201).json({ message: 'Registered', role: assignedRole })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.post('/login', async (req, res) => {
  const db = getDB()
  const { email, password } = req.body
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
  const user = await db.collection('users').findOne({ email: normalizedEmail })
  if (!user) return res.status(401).json({ message: 'Invalid credentials' })
  if (user.status === 'blocked') return res.status(403).json({ message: 'This account is blocked' })
  if (!user.password) return res.status(401).json({ message: 'Use Google login for this account' })

  const match = await bcrypt.compare(password, user.password)
  if (!match) return res.status(401).json({ message: 'Invalid credentials' })

  const token = signToken(user)
  res.cookie('token', token, cookieOpts)
  res.json({ message: 'Logged in', role: user.role })
})

router.post('/logout', (req, res) => {
  res.clearCookie('token', cookieOpts)
  res.json({ message: 'Logged out' })
})

router.post('/google-login', async (req, res) => {
  try {
    const { idToken } = req.body
    const payload = await verifyGoogleToken(idToken)
    if (process.env.GOOGLE_CLIENT_ID && payload.aud !== process.env.GOOGLE_CLIENT_ID) {
      return res.status(401).json({ message: 'Google token was issued for a different app' })
    }
    if (payload.email_verified === false) {
      return res.status(401).json({ message: 'Google account email is not verified' })
    }
    const db = getDB()
    let user = await db.collection('users').findOne({ email: payload.email })
    if (!user) {
      const result = await db.collection('users').insertOne({
        name: payload.name,
        email: payload.email,
        photo: payload.picture || '',
        role: 'patient',
        status: 'active',
        createdAt: new Date()
      })
      user = { _id: result.insertedId, email: payload.email, role: 'patient' }
    }
    const token = signToken(user)
    res.cookie('token', token, cookieOpts)
    res.json({ message: 'Logged in', role: user.role })
  } catch (err) {
    res.status(401).json({ message: err.message || 'Google login failed' })
  }
})

router.get('/me', async (req, res) => {
  const token = req.cookies?.token
  if (!token) return res.status(401).json({ message: 'Not authenticated' })
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET)
    const db = getDB()
    const user = await db.collection('users').findOne(
      { email: decoded.email },
      { projection: { password: 0 } }
    )
    res.json(user)
  } catch {
    res.status(401).json({ message: 'Invalid token' })
  }
})

module.exports = router
