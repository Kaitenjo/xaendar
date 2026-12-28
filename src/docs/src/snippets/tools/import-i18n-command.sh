# Merge the translations of the files into the catalogs of their languages
xd import-i18n translations/messages.it.xlf translations/messages.pt-BR.xlf

# A file with no trgLang: give the language
xd import-i18n translations/messages.xlf --locale it
