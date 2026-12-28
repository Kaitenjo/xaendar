# A new project speaking English and Italian from one build: the name before the option.
# With --routing the URL tells the language (/it/about), without it every language has the same URLs
xd new shop --i18n runtime --ssr --routing

# Develop and build every language at once: no --locale here
xd start
xd build
