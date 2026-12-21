# Creates src/pages/users-page/ and adds the route "users" to src/app.routes.ts
xd generate page users-page
xd g p users-page

# The path of the route, when it is not the name of the page
xd g p user-list --route admin/users

# Another table of routes, its pages beside it; or another folder for the page
xd g p roles-page --routes src/admin/admin.routes.ts
xd g p cart-page --path src/shop