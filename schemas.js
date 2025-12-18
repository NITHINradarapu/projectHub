const Joi = require('joi');

// Schema validation for project
module.exports.projectSchema = Joi.object({
    project: Joi.object({
        title: Joi.string().min(3).max(100).required(),
        description: Joi.string().min(10).max(1000).required(),
        techStack: Joi.alternatives().try(
            Joi.string().allow(''),
            Joi.array().items(Joi.string())
        ).optional(),
        date: Joi.date().optional()
    }).required()
});
