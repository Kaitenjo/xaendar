# From the folder of the project: write the catalog of the source language
# and check the translations of the others
xd extract-i18n

# In CI: write nothing, fail when a file is out of date or a translation is wrong
xd extract-i18n --check

# Also remove the translations of messages the project no longer has
xd extract-i18n --clean

# Also write an XLIFF 2.0 file for each language, to hand to translators
xd extract-i18n --format xliff
