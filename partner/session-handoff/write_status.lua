-- write_status.lua — report a status at most once a second: a temporary file, then
-- the rename, so a reader never sees half of it. Write only after reading session.txt.
-- (Run here on Windows: the first rename is refused once the file exists — see below.)
--
--   local write_status = dofile("write_status.lua").write_status
--   write_status("in_session", 2, "")
local M = {}

local function partner_dir()
  local dir = os.getenv("VICEM_PARTNER_DIR")
  if dir and dir ~= "" then return dir end
  local la = os.getenv("LOCALAPPDATA")
  if not la or la == "" then return nil end
  return la .. "/ViceM/partner"
end

function M.write_status(state, players, detail)
  local dir = partner_dir()
  if not dir then return false, "no folder" end
  local tmp, path = dir .. "/status.txt.tmp", dir .. "/status.txt"
  local f, err = io.open(tmp, "wb")
  if not f then return false, err end
  -- a detail is one line: a CR or an LF becomes a space. (In a Lua pattern `%r`
  -- is the LETTER r, not a return — the escapes need their backslashes.)
  local text = (detail or ""):gsub("[\r\n]", " ")
  f:write(string.format("v=1\nstate=%s\nplayers=%d\ndetail=%s\n", state, players or 0, text))
  f:close()
  -- Where the rename replaces (POSIX) the swap is atomic. The C runtime on
  -- Windows refuses to rename over a file that is there: the old one goes, then again.
  local ok, why = os.rename(tmp, path)
  if not ok then
    os.remove(path)
    ok, why = os.rename(tmp, path)
  end
  return ok, why
end

return M
