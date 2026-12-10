(function () {
  "use strict";

  var KEY = "authkeeper.waitlist";
  var yearNodes = document.querySelectorAll("[data-year]");
  yearNodes.forEach(function (node) { node.textContent = String(new Date().getFullYear()); });

  var toggle = document.getElementById("nav-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = document.body.classList.toggle("nav-open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) {
        document.body.classList.remove("nav-open");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  var form = document.getElementById("waitlist-form");
  if (!form) return;
  var success = document.getElementById("waitlist-success");
  var alertBox = document.getElementById("form-errors");
  var roles = ["BCBA / clinical director", "Office manager", "Authorization specialist", "Practice owner", "Other"];

  function storageOk() {
    try {
      var probe = "__authkeeper_waitlist_probe__";
      localStorage.setItem(probe, "1");
      localStorage.removeItem(probe);
      return true;
    } catch (err) {
      return false;
    }
  }

  function loadList() {
    try {
      var parsed = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }

  function setError(id, message) {
    var input = document.getElementById(id);
    var slot = document.getElementById(id + "-error");
    if (slot) slot.textContent = message || "";
    if (input) input.setAttribute("aria-invalid", message ? "true" : "false");
  }

  function showSuccess(entry, returning) {
    form.hidden = true;
    success.hidden = false;
    document.getElementById("success-title").textContent = returning
      ? "You're already on this browser's waitlist."
      : "You're on the waitlist — on this browser.";
    document.getElementById("success-copy").textContent = returning
      ? "We found a saved signup for " + entry.email + ". Nothing was uploaded."
      : "We saved " + entry.name + " from " + entry.clinic + " in this browser. Nothing was uploaded.";
    document.getElementById("success-name").textContent = entry.name;
    document.getElementById("success-email").textContent = entry.email;
    document.getElementById("success-clinic").textContent = entry.clinic;
    document.getElementById("success-role").textContent = entry.role;
    document.getElementById("success-clients").textContent = String(entry.clients);
    if (!returning) document.getElementById("success-title").focus();
  }

  var existing = loadList();
  if (existing.length) showSuccess(existing[existing.length - 1], true);

  document.getElementById("waitlist-another").addEventListener("click", function () {
    success.hidden = true;
    form.hidden = false;
    form.reset();
    ["name", "email", "clinic", "role", "clients"].forEach(function (id) { setError(id, ""); });
    alertBox.textContent = "";
    document.getElementById("name").focus();
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var name = document.getElementById("name").value.trim();
    var email = document.getElementById("email").value.trim();
    var clinic = document.getElementById("clinic").value.trim();
    var role = document.getElementById("role").value;
    var clientsRaw = document.getElementById("clients").value.trim();
    var clients = Number(clientsRaw);
    var errors = [];
    if (name.length < 2) errors.push(["name", "Enter your name."]);
    else setError("name", "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push(["email", "Enter a valid email address."]);
    else setError("email", "");
    if (clinic.length < 2) errors.push(["clinic", "Enter the clinic name."]);
    else setError("clinic", "");
    if (roles.indexOf(role) === -1) errors.push(["role", "Choose a role."]);
    else setError("role", "");
    if (!Number.isInteger(clients) || clients < 1 || clients > 500) errors.push(["clients", "Enter a whole number of clients from 1 to 500."]);
    else setError("clients", "");
    errors.forEach(function (pair) { setError(pair[0], pair[1]); });
    if (errors.length) {
      alertBox.textContent = "Check the highlighted fields.";
      document.getElementById(errors[0][0]).focus();
      return;
    }
    alertBox.textContent = "";
    if (!storageOk()) {
      alertBox.textContent = "This browser blocked local storage, so the signup could not be saved.";
      return;
    }
    var entry = {
      name: name,
      email: email,
      clinic: clinic,
      role: role,
      clients: clients,
      createdAt: new Date().toISOString()
    };
    var list = loadList();
    var index = -1;
    list.forEach(function (item, i) {
      if (String(item.email || "").toLowerCase() === email.toLowerCase()) index = i;
    });
    if (index >= 0) list[index] = entry;
    else list.push(entry);
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch (err) {
      alertBox.textContent = "This browser blocked local storage, so the signup could not be saved.";
      return;
    }
    showSuccess(entry, false);
  });
})();
