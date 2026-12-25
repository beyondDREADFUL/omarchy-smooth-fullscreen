-- Hyprland's own window animation stays out of a browser's fullscreen: the page inside
-- changes size at once, so only its edges would move. Every other animation is untouched.
local browsers, tag = "^(helium|chrom|google-chrome|brave|microsoft-edge|vivaldi).*", "smooth-fullscreen"

hl.window_rule({ name = "smooth-fullscreen", match = { class = browsers, fullscreen_state_internal = 2 }, no_anim = true })
-- That rule is gone when the window starts to shrink. The tag stays until it has landed.
hl.window_rule({ name = "smooth-fullscreen-leaving", match = { class = browsers, tag = tag }, no_anim = true })

local function browser(class)
  for _, name in ipairs({ "helium", "chrom", "google%-chrome", "brave", "microsoft%-edge", "vivaldi" }) do
    if (class or ""):lower():match("^" .. name) then return true end
  end
end

hl.on("window.fullscreen", function(window)
  if not window or not browser(window.class) then return end
  if (window.fullscreen or 0) == 2 then
    hl.dispatch(hl.dsp.window.tag({ tag = "+" .. tag, window = window }))
  else
    hl.timer(function()
      if not window.address or (window.fullscreen or 0) == 2 then return end
      hl.dispatch(hl.dsp.window.tag({ tag = "-" .. tag, window = window }))
    end, { type = "oneshot", timeout = 500 })
  end
end)
