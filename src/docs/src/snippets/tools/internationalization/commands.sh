# A new project built in English and Italian, with server-side rendering and the router
xd new shop --ssr --routing --i18n

# Develop in one language: the source one, or the one given
xd start --locale it

# Build every language into dist/<locale>, or one of them
xd build
xd build --locale it

# Serve every language under its prefix, as a static host does
xd preview
