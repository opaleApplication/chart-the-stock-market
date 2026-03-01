const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const PORT = process.env.PORT || 3000;
const INITIAL_STOCKS = ["AAPL", "MSFT", "GOOGL"];
const YAHOO_CHART_ENDPOINT = "https://query1.finance.yahoo.com/v8/finance/chart";
const RANGE = "3mo";
const INTERVAL = "1d";

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));

const stocks = new Map();
let initialLoadPromise = Promise.resolve();

function normalizeSymbol(value) {
  return String(value || "").trim().toUpperCase();
}

async function fetchStockHistory(symbol) {
  const url = `${YAHOO_CHART_ENDPOINT}/${encodeURIComponent(
    symbol
  )}?range=${RANGE}&interval=${INTERVAL}&includePrePost=false&events=div,splits`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Unable to fetch ${symbol}. HTTP ${response.status}`);
  }

  const payload = await response.json();
  const result = payload?.chart?.result?.[0];
  const error = payload?.chart?.error;
  const quote = result?.indicators?.quote?.[0];
  const timestamps = result?.timestamp;
  const closes = quote?.close;

  if (error || !Array.isArray(timestamps) || !Array.isArray(closes)) {
    throw new Error(`Invalid symbol or unavailable market data for ${symbol}`);
  }

  const points = timestamps
    .map((ts, index) => {
      const close = closes[index];
      if (typeof close !== "number") {
        return null;
      }

      return {
        date: new Date(ts * 1000).toISOString().slice(0, 10),
        close: Number(close.toFixed(2))
      };
    })
    .filter(Boolean);

  if (!points.length) {
    throw new Error(`No recent market data for ${symbol}`);
  }

  return { symbol, points };
}

async function loadInitialStocks() {
  const results = await Promise.allSettled(INITIAL_STOCKS.map(fetchStockHistory));
  results.forEach((result) => {
    if (result.status === "fulfilled") {
      stocks.set(result.value.symbol, result.value);
      return;
    }

    console.error("Initial load error:", result.reason?.message || result.reason);
  });
}

function getStocksSnapshot() {
  return Array.from(stocks.values());
}

initialLoadPromise = loadInitialStocks();

io.on("connection", (socket) => {
  initialLoadPromise
    .catch(() => {})
    .finally(() => {
      socket.emit("stocks:init", { stocks: getStocksSnapshot() });
    });

  socket.on("stocks:add", async ({ symbol }) => {
    const normalized = normalizeSymbol(symbol);

    if (!normalized) {
      socket.emit("stocks:error", { message: "Please provide a stock symbol." });
      return;
    }

    if (stocks.has(normalized)) {
      socket.emit("stocks:error", { message: `${normalized} is already in the chart.` });
      return;
    }

    try {
      const stock = await fetchStockHistory(normalized);
      stocks.set(normalized, stock);
      io.emit("stocks:added", stock);
    } catch (error) {
      socket.emit("stocks:error", {
        message: error?.message || `Could not add ${normalized}.`
      });
    }
  });

  socket.on("stocks:remove", ({ symbol }) => {
    const normalized = normalizeSymbol(symbol);

    if (!stocks.has(normalized)) {
      socket.emit("stocks:error", { message: `${normalized} is not currently tracked.` });
      return;
    }

    stocks.delete(normalized);
    io.emit("stocks:removed", { symbol: normalized });
  });
});

server.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
