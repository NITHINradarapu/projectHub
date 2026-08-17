const Joi = require('joi');

// Schema validation for project
module.exports.projectSchema = Joi.object({
    project: Joi.object({
        title: Joi.string().min(3).max(100).trim().required(),
        description: Joi.string().min(10).max(1000).trim().required(),
        techStack: Joi.alternatives().try(
            Joi.string().max(500),
            Joi.array().items(Joi.string().max(50)).min(1).max(20)
        ).required(),
        date: Joi.date().required(),
        maxTeamSize: Joi.number().integer().min(1).max(20).optional()
    }).required()
}).unknown();

// Schema validation for enrollment
module.exports.enrollmentSchema = Joi.object({
    message: Joi.string().allow('').max(500).trim().optional(),
    skills: Joi.string().allow('').max(500).optional()
}).unknown();

// Schema validation for user signup
module.exports.userSchema = Joi.object({
    username: Joi.string().min(3).max(30).alphanum().trim().required(),
    email: Joi.string().email().lowercase().trim().required(),
    password: Joi.string().min(6).max(50).required()
}).unknown();
