const express = require('express')
const router  = express.Router()
const { ObjectId } = require('mongodb')
const { getDB } = require('../config/db')
const verifyJWT = require('../middleware/verifyJWT')
const verifyRole = require('../middleware/verifyRole')

// public: get all verified doctors (search, filter, sort, pagination)
router.get('/', async (req, res) => {
    const db = getDB()
    const { search = '', specialization = '', sortBy = 'name', page = 1, limit = 6 } = req.query

    const query = { verificationStatus: 'verified' }
    if (search) {
        query.$or = [
            { doctorName: { $regex: search, $options: 'i' } },
            { specialization: { $regex: search, $options: 'i' } }
        ]
    }
    if (specialization) query.specialization = specialization

    const sortMap = {
        fee_asc: { consultationFee: 1 },
        fee_desc: { consultationFee: -1 },
        experience: { experience: -1 },
        rating: { averageRating: -1 }
    }
    const sort = sortMap[sortBy] || { doctorName: 1 }

    const skip = (Number(page) - 1) * Number(limit)
    const [doctors, total] = await Promise.all([
        db.collection('doctors').find(query).sort(sort).skip(skip).limit(Number(limit)).toArray(),
        db.collection('doctors').countDocuments(query)
    ])

    res.json({ doctors, total, page: Number(page), pages: Math.ceil(total / Number(limit)) })
})

// public: platform stats for the home page
router.get('/stats/public', async (req, res) => {
    const db = getDB()
    const [doctors, patients, appointments, reviews] = await Promise.all([
        db.collection('doctors').countDocuments({ verificationStatus: 'verified' }),
        db.collection('users').countDocuments({ role: 'patient' }),
        db.collection('appointments').countDocuments(),
        db.collection('reviews').countDocuments()
    ])
    res.json({ doctors, patients, appointments, reviews })
})

// doctor gets own profile
router.get('/profile/me', verifyJWT, verifyRole('doctor'), async (req, res) => {
    const db = getDB()
    const doctor = await db.collection('doctors').findOne({ userId: req.user.id })
    if (!doctor) return res.status(404).json({ message: 'Doctor profile not found' })
    res.json(doctor)
})

router.get('/:id', async (req, res) => {
    const db = getDB()
    try {
        const doctor = await db.collection('doctors').findOne({ _id: new ObjectId(req.params.id) })
        if (!doctor) return res.status(404).json({ message: 'Doctor not found' })
        res.json(doctor)
    } catch {
        res.status(400).json({ message: 'Invalid id' })
    }
})

// doctor updates their own profile
router.put('/profile', verifyJWT, verifyRole('doctor'), async (req, res) => {
    const db = getDB()
    const { qualifications, experience, consultationFee, availableDays, availableSlots, hospitalName, profileImage } = req.body
    await db.collection('doctors').updateOne(
        { userId: req.user.id },
        { $set: { qualifications, experience, consultationFee, availableDays, availableSlots, hospitalName, profileImage } }
    )
    res.json({ message: 'Profile updated' })
})

// doctor apply (first time)
router.post('/apply', verifyJWT, verifyRole('patient'), async (req, res) => {
    const db = getDB()
    const { doctorName, specialization, qualifications, experience, consultationFee, hospitalName, profileImage } = req.body
    const existing = await db.collection('doctors').findOne({ userId: req.user.id })
    if (existing) return res.status(400).json({ message: 'Already applied' })

    await db.collection('doctors').insertOne({
        doctorName,
        specialization,
        qualifications,
        experience: Number(experience),
        consultationFee: Number(consultationFee),
        hospitalName,
        profileImage: profileImage || '',
        availableDays: [],
        availableSlots: [],
        verificationStatus: 'pending',
        averageRating: 0,
        reviewCount: 0,
        userId: req.user.id,
        createdAt: new Date()
    })

    await db.collection('users').updateOne({ email: req.user.email }, { $set: { role: 'doctor' } })
    res.status(201).json({ message: 'Application submitted' })
})

module.exports = router
