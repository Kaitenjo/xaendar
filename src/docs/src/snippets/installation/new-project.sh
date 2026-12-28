# Install the CLI once, globally
npm install --global @xaendar/cli

# Scaffold a project: asks the format of the stylesheets, creates the folder, writes the files and runs npm install
xd new my-app
# or, without installing the CLI: npm create xaendar my-app
# (its options follow a --, as in npm create xaendar my-app -- --ssr --routing)

# Start the dev server on http://localhost:4200
cd my-app
npm start
