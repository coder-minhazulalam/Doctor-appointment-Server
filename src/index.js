require('dotenv').config()
const express = require('express')
const cors = require('cors')
const cookieParser = require('cookie-parser')
const { connectDB } = require('./config/db')

const authRoutes = require('./routes/auth')
const usersRoutes = require('./routes/users')
const doctorsRoutes = require('./routes/doctors')
const appointmentsRoutes = require('./routes/appointments')
const paymentsRoutes = require('./routes/payments')
const reviewsRoutes = require('./routes/reviews')
const prescriptionsRoutes = require('./routes/prescriptions')
const adminRoutes = require('./routes/admin')

const app = express()
const PORT = process.env.PORT || 5000

const allowedOrigins = (process.env.CLIENT_URL || '').split(',').map(s => s.trim()).filter(Boolean)
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.some(o => origin.startsWith(o))) return cb(null, true)
    cb(new Error('Not allowed by CORS'))
  },
  credentials: true
}))
app.use(express.json())
app.use(cookieParser())

app.use('/api/auth', authRoutes)
app.use('/api/users', usersRoutes)
app.use('/api/doctors', doctorsRoutes)
app.use('/api/appointments', appointmentsRoutes)
app.use('/api/payments', paymentsRoutes)
app.use('/api/reviews', reviewsRoutes)
app.use('/api/prescriptions', prescriptionsRoutes)
app.use('/api/admin', adminRoutes)

app.get('/', (req, res) => res.send('MediCare Connect API'))

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'medicare-connect-api', timestamp: new Date().toISOString() })
})

connectDB()
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`))
  })
  .catch((err) => {
    console.warn(`MongoDB not connected (${err.message}). Starting server on port ${PORT}...`)
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`))
  })
