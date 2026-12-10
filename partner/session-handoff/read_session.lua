-- read_session.lua — ViceM's partner hand-off, read in plain Lua 5.4 (io only).
-- Free to paste into a client. The contract: README.md beside this file.
--
--   local s, why = read_session()
--   if s then  -- s.server, s.code, s.name, s.expires (as written)
--   else       -- why: "no folder" | "no hand-off" | "version 2" | "not whole"
local M = {}

local function partner_dir()
  local dir = os.getenv("VICEM_PARTNER_DIR")
  if dir and dir ~= "" then return dir end
  local la = os.getenv("LOCALAPPDATA")
  if not la or la == "" then return nil end
  return la .. "/ViceM/partner"
end

-- key=value lines: the FIRST '=' splits; blank lines and '#' comments skipped.
local function fields(text)
  local out = {}
  for line in (text .. "\n"):gmatch("([^\r\n]*)\r?\n") do
    if line ~= "" and line:sub(1, 1) ~= "#" then
      local k, v = line:match("^([^=]*)=(.*)$")
      if k and k ~= "" then out[k] = v end
    end
  end
  return out
end

function M.read_session()
  local dir = partner_dir()
  if not dir then return nil, "no folder" end
  local f = io.open(dir .. "/session.txt", "rb")
  if not f then return nil, "no hand-off" end -- the player is not joining
  local text = f:read("a") or ""
  f:close()
  local p = fields(text)
  if p.v ~= "1" then return nil, "version " .. tostring(p.v) end
  if not p.server or not p.expires then return nil, "not whole" end
  return { server = p.server, code = p.code or "", name = p.name or "", expires = p.expires }
end

return M
