const STORAGE_KEY = "water-supplier-data";

const registerForm = document.getElementById("registerForm");
const billForm = document.getElementById("billForm");
const paymentForm = document.getElementById("paymentForm");
const ledgerBody = document.getElementById("ledgerBody");
const searchInput = document.getElementById("searchInput");
const activityFeed = document.getElementById("activityFeed");
const statCustomers = document.getElementById("statCustomers");
const statBilled = document.getElementById("statBilled");
const statCollected = document.getElementById("statCollected");

const registerMessage = document.getElementById("registerMessage");
const billMessage = document.getElementById("billMessage");
const paymentMessage = document.getElementById("paymentMessage");

const defaultState = {
  customers: [],
  bills: [],
  payments: [],
  activity: [],
};

const loadState = () => {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return structuredClone(defaultState);
  try {
    return { ...defaultState, ...JSON.parse(raw) };
  } catch (error) {
    console.warn("Failed to parse storage", error);
    return structuredClone(defaultState);
  }
};

const saveState = (state) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
};

let state = loadState();

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 2,
  }).format(value || 0);

const pushActivity = (entry) => {
  state.activity.unshift({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    ...entry,
  });
  state.activity = state.activity.slice(0, 12);
};

const findCustomer = (meter) =>
  state.customers.find((customer) => customer.meter.toLowerCase() === meter.toLowerCase());

const calculateOutstanding = (customer) => {
  const bills = state.bills.filter((bill) => bill.meter === customer.meter);
  const payments = state.payments.filter((payment) => payment.meter === customer.meter);
  const billedTotal = bills.reduce((sum, bill) => sum + bill.amount, 0);
  const paymentTotal = payments.reduce((sum, payment) => sum + payment.amount, 0);
  return customer.balance + billedTotal - paymentTotal;
};

const renderStats = () => {
  const totalBilled = state.bills.reduce((sum, bill) => sum + bill.amount, 0);
  const totalCollected = state.payments.reduce((sum, payment) => sum + payment.amount, 0);
  statCustomers.textContent = state.customers.length.toString();
  statBilled.textContent = formatCurrency(totalBilled);
  statCollected.textContent = formatCurrency(totalCollected);
};

const renderLedger = (filter = "") => {
  const query = filter.trim().toLowerCase();
  const customers = state.customers.filter((customer) => {
    if (!query) return true;
    return (
      customer.name.toLowerCase().includes(query) ||
      customer.meter.toLowerCase().includes(query) ||
      customer.zone.toLowerCase().includes(query)
    );
  });

  if (!customers.length) {
    ledgerBody.innerHTML =
      "<tr><td colspan=\"8\" class=\"empty\">No customers match this search.</td></tr>";
    return;
  }

  ledgerBody.innerHTML = customers
    .map((customer) => {
      const bills = state.bills.filter((bill) => bill.meter === customer.meter);
      const payments = state.payments.filter((payment) => payment.meter === customer.meter);
      const latestBill = bills.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const lastPayment = payments.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      return `
        <tr>
          <td>${customer.name}</td>
          <td>${customer.meter}</td>
          <td>${customer.zone}</td>
          <td>${customer.phone}</td>
          <td>${formatCurrency(customer.balance)}</td>
          <td>${formatCurrency(calculateOutstanding(customer))}</td>
          <td>${latestBill ? `${latestBill.period} · ${formatCurrency(latestBill.amount)}` : "—"}</td>
          <td>${lastPayment ? `${formatCurrency(lastPayment.amount)} · ${lastPayment.method}` : "—"}</td>
        </tr>
      `;
    })
    .join("");
};

const renderActivity = () => {
  if (!state.activity.length) {
    activityFeed.innerHTML = "<p class=\"empty\">No activity yet.</p>";
    return;
  }

  activityFeed.innerHTML = state.activity
    .map((item) => {
      return `
        <div class="activity-card">
          <strong>${item.title}</strong>
          <span>${item.detail}</span>
          <small>${new Date(item.createdAt).toLocaleString()}</small>
        </div>
      `;
    })
    .join("");
};

const showMessage = (element, text, tone = "") => {
  element.textContent = text;
  element.style.color = tone === "success" ? "var(--success)" : "var(--muted)";
  setTimeout(() => {
    element.textContent = "";
  }, 4000);
};

registerForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(registerForm);
  const meter = formData.get("meter").toString().trim();

  if (findCustomer(meter)) {
    showMessage(registerMessage, "This meter number is already registered.");
    return;
  }

  const customer = {
    id: crypto.randomUUID(),
    name: formData.get("name").toString().trim(),
    meter,
    zone: formData.get("zone").toString().trim(),
    phone: formData.get("phone").toString().trim(),
    balance: Number.parseFloat(formData.get("balance") || "0"),
  };

  state.customers.push(customer);
  pushActivity({
    title: "New customer registered",
    detail: `${customer.name} (${customer.meter}) in ${customer.zone}.`,
  });
  saveState(state);
  registerForm.reset();
  showMessage(registerMessage, "Customer added successfully.", "success");
  renderAll();
});

billForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(billForm);
  const meter = formData.get("meter").toString().trim();
  const customer = findCustomer(meter);

  if (!customer) {
    showMessage(billMessage, "No customer found for that meter number.");
    return;
  }

  const bill = {
    id: crypto.randomUUID(),
    meter: customer.meter,
    period: formData.get("period").toString().trim(),
    usage: Number.parseFloat(formData.get("usage")),
    amount: Number.parseFloat(formData.get("amount")),
    due: formData.get("due").toString(),
    createdAt: new Date().toISOString(),
  };

  state.bills.push(bill);
  pushActivity({
    title: "Bill generated",
    detail: `${customer.name} billed ${formatCurrency(bill.amount)} for ${bill.period}.`,
  });
  saveState(state);
  billForm.reset();
  showMessage(billMessage, "Bill saved and ready to send.", "success");
  renderAll();
});

paymentForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(paymentForm);
  const meter = formData.get("meter").toString().trim();
  const customer = findCustomer(meter);

  if (!customer) {
    showMessage(paymentMessage, "No customer found for that meter number.");
    return;
  }

  const payment = {
    id: crypto.randomUUID(),
    meter: customer.meter,
    amount: Number.parseFloat(formData.get("amount")),
    method: formData.get("method").toString(),
    reference: formData.get("reference").toString(),
    createdAt: new Date().toISOString(),
  };

  state.payments.push(payment);
  pushActivity({
    title: "Payment recorded",
    detail: `${customer.name} paid ${formatCurrency(payment.amount)} via ${payment.method}.`,
  });
  saveState(state);
  paymentForm.reset();
  showMessage(paymentMessage, "Payment saved.", "success");
  renderAll();
});

searchInput.addEventListener("input", (event) => {
  renderLedger(event.target.value);
});

const renderAll = () => {
  renderStats();
  renderLedger(searchInput.value);
  renderActivity();
};

renderAll();
