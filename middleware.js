module.exports.isLoggedIn = (req,res,next) => {
    if(!req.isAuthenticated()){
        req.session.redirectUrl = req.originalUrl;
        req.flash("error","You must be logged in to access that page");
        return res.redirect("/login");
    }
    next();
}

module.exports.saveRedirectUrl = (req,res,next) => {
    if(req.session.redirectUrl){
        res.locals.redirectUrl = req.session.redirectUrl;
        // delete req.session.redirectUrl;
    }
    next();

}

module.exports.isOwner = async (req,res,next) => {
    const { id } = req.params;
    const Project = require('./models/project');
    const project = await Project.findById(id);
    if(!project){
        req.flash("error","Project not found!");
        return res.redirect("/projects");
    }
    if(!project.owner.equals(req.user._id)){
        req.flash("error","You don't have permission to do that!");
        return res.redirect(`/projects/${id}`);
    }
    next();
}