# Install the CLI once, globally
npm install --global @xaendar/cli

# Scaffold a project: asks the format of the stylesheets, creates the folder, writes the files and runs npm install
xd new my-app
# or, without installing the CLI: npx @xaendar/cli new my-app

# Start the dev server on http://localhost:4200
cd my-app
npm start
