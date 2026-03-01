const socket = io();
const stocks = new Map();

const colors = [
  "#7ec8ff",
  "#f8bbd0",
  "#b7f0ad",
  "#ffe38a",
  "#c6b3ff",
  "#ffb38a",
  "#85f0d3",
  "#ffd4fa"
];

const form = document.getElementById("add-stock-form");
const symbolInput = document.getElementById("symbol-input");
const messageEl = document.getElementById("message");
const listEl = document.getElementById("stocks-list");

const ctx = document.getElementById("stock-chart");
const chart = new Chart(ctx, {
  type: "line",
  data: {
    labels: [],
    datasets: []
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: "index",
      intersect: false
    },
    plugins: {
      legend: {
        labels: {
          color: "#ecf0fa"
        }
      }
    },
    scales: {
      x: {
        ticks: {
          color: "#a5b0c7",
          maxTicksLimit: 10
        },
        grid: {
          color: "rgba(165,176,199,0.12)"
        }
      },
      y: {
        ticks: {
          color: "#a5b0c7"
        },
        grid: {
          color: "rgba(165,176,199,0.12)"
        }
      }
    }
  }
});

function showMessage(text, type = "") {
  messageEl.textContent = text;
  messageEl.className = "";

  if (type === "error") {
    messageEl.classList.add("message-error");
  } else if (type === "ok") {
    messageEl.classList.add("message-ok");
  }
}

function symbolColor(symbol) {
  let hash = 0;
  for (let i = 0; i < symbol.length; i += 1) {
    hash = (hash << 5) - hash + symbol.charCodeAt(i);
    hash |= 0;
  }

  return colors[Math.abs(hash) % colors.length];
}

function getSortedDates() {
  const set = new Set();
  stocks.forEach(({ points }) => {
    points.forEach((point) => set.add(point.date));
  });

  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function renderChart() {
  const labels = getSortedDates();
  const datasets = Array.from(stocks.values()).map(({ symbol, points }) => {
    const byDate = new Map(points.map((point) => [point.date, point.close]));

    return {
      label: symbol,
      data: labels.map((date) => (byDate.has(date) ? byDate.get(date) : null)),
      borderColor: symbolColor(symbol),
      pointRadius: 0,
      borderWidth: 2,
      spanGaps: true,
      tension: 0.2
    };
  });

  chart.data.labels = labels;
  chart.data.datasets = datasets;
  chart.update();
}

function renderList() {
  listEl.innerHTML = "";
  const symbols = Array.from(stocks.keys()).sort((a, b) => a.localeCompare(b));

  symbols.forEach((symbol) => {
    const item = document.createElement("li");
    const label = document.createElement("span");
    const button = document.createElement("button");

    label.textContent = symbol;
    button.textContent = "Remove";
    button.type = "button";
    button.className = "remove-btn";
    button.addEventListener("click", () => {
      socket.emit("stocks:remove", { symbol });
    });

    item.appendChild(label);
    item.appendChild(button);
    listEl.appendChild(item);
  });
}

function upsertStock(stock) {
  if (!stock?.symbol || !Array.isArray(stock?.points)) {
    return;
  }

  stocks.set(stock.symbol, stock);
  renderChart();
  renderList();
}

socket.on("stocks:init", ({ stocks: initialStocks }) => {
  stocks.clear();
  (initialStocks || []).forEach((stock) => {
    stocks.set(stock.symbol, stock);
  });
  renderChart();
  renderList();
});

socket.on("stocks:added", (stock) => {
  upsertStock(stock);
  showMessage(`${stock.symbol} added.`, "ok");
});

socket.on("stocks:removed", ({ symbol }) => {
  stocks.delete(symbol);
  renderChart();
  renderList();
  showMessage(`${symbol} removed.`, "ok");
});

socket.on("stocks:error", ({ message }) => {
  showMessage(message || "An unexpected error occurred.", "error");
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const symbol = symbolInput.value.trim().toUpperCase();

  if (!symbol) {
    showMessage("Please enter a stock symbol.", "error");
    return;
  }

  socket.emit("stocks:add", { symbol });
  symbolInput.value = "";
  symbolInput.focus();
});
