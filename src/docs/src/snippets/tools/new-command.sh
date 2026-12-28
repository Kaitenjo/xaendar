# Asks the format of the stylesheets, creates ./my-app, writes the project, then runs npm install in it
xd new my-app

# Somewhere else: the project folder is created inside the given path
xd new my-app --path ../projects

# The format of the stylesheets, without asking: css, scss, sass (indented syntax) or less
xd new my-app --style scss


# With the router: the table of the routes, a first page and the outlet showing it (with --ssr too)
xd new my-app --routing

# Built once for each of its languages: the i18n section of xaendar.json, their catalogs and @xaendar/i18n (with --ssr too)
xd new my-app --i18n

# One build speaking every language, changed in place: the name of the project before the option
xd new my-app --i18n runtime