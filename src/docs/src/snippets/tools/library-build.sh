xd add library @acme/ui

xd build         # the application, then the libraries
xd build --app   # the application alone
xd build --libs  # the libraries alone
xd build ui      # @acme/ui, with the libraries it depends on
