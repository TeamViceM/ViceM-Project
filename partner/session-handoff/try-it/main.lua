-- try-it/main.lua — reads the sample hand-off and prints what a client would get.
local pack = arg[1] or "."
local read_session = dofile(pack .. "/read_session.lua").read_session
local s, why = read_session()
if not s then
  print("no hand-off (" .. why .. "): stay offline")
  os.exit(1)
end
print("server=" .. s.server)
print("code=" .. s.code)
print("name=" .. s.name)
print("expires=" .. s.expires)
