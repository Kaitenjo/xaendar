# From the folder of the project: creates src/user-card/ with the four files of a component;
# the stylesheet has the format of xaendar.json
xd generate component user-card --path src
xd g c user-card -p src

# In another folder
xd g c user-card -p src/app/users

# Replaces the folder if it exists already
xd g c user-card -p src --force
