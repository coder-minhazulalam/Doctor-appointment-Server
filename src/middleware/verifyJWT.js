const jwt = require('jsonwebtoken')
const { getDB } = require('../config/db')

const verifyJWT = async (req, res, next) => {
  const token = req.cookies?.token || req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(401).json({ message: 'Unauthorized' })

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET)
    const db = getDB()
    const user = await db.collection('users').findOne(
      { email: decoded.email },
      { projection: { password: 0 } }
    )
    if (!user || user.status === 'blocked') return res.status(403).json({ message: 'Forbidden' })
    req.user = { id: user._id.toString(), email: user.email, role: user.role }
    next()
  } catch {
    return res.status(403).json({ message: 'Forbidden' })
  }
}

module.exports = verifyJWT
