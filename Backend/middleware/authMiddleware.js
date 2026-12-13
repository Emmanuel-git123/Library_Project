const jwt = require('jsonwebtoken');
const { config } = require('../config/env');

const authMiddleware=(req,res,next)=>{
    const authHeader=req.headers.authorization;

    if(!authHeader||!authHeader.startsWith("Bearer ")){
        return res.status(401).json({message:"Access denied, token is not provided"});
    }

    const token=authHeader.split(' ')[1];

    try {
        const decoded=jwt.verify(token,config.jwtSecret);
        req.user=decoded;
        next();
    } catch (error) {
        console.error("Invalid token:", error.message);
        res.status(401).json({ message: "Invalid or expired token" });
    }
}

module.exports=authMiddleware;