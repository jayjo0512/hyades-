// Loads before the app. If Hyades breaks before it can draw anything,
// show the error instead of a blank window.
(function () {
  function show(text) {
    var root = document.getElementById("root");
    if (!root || root.childElementCount > 0) return; // the app is drawing; its own crash screen handles it
    var box = document.createElement("pre");
    box.setAttribute("role", "alert");
    box.style.cssText = "margin:40px;padding:20px;border:1px solid #e8806a;border-radius:12px;background:#151a33;color:#d7dbef;font:12px ui-monospace,monospace;white-space:pre-wrap";
    box.textContent = "Hyades couldn't start. Take a screenshot of this so it can be fixed.\n\n" + text;
    root.appendChild(box);
  }
  window.addEventListener("error", function (e) {
    show((e.message || "Unknown error") + (e.filename ? "\n" + e.filename + ":" + e.lineno : "") + (e.error && e.error.stack ? "\n\n" + e.error.stack : ""));
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason;
    show("Unhandled: " + (r && r.stack ? r.stack : String(r)));
  });
  // Nothing drawn after 8 seconds and no error? Say so.
  setTimeout(function () { show("Nothing loaded after 8 seconds, and no error was reported."); }, 8000);
})();
