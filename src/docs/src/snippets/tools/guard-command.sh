# From the folder of the project: creates src/auth.guard.ts and src/auth.guard.spec.ts
xd generate guard auth --path src
xd g gd auth -p src

# In another folder
xd g gd has-role -p src/core/guards