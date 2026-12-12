const TIME_SLOTS = [
  "17:00", "17:30", "18:00", "18:30",
  "19:00", "19:30", "20:00", "20:30",
  "21:00", "21:30", "22:00"
];

const DEVICES = ["Switch", "PC"];

function getTodayJST() {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 予約一覧の取得
    if (url.pathname === "/api/reservations" && request.method === "GET") {
      const date = url.searchParams.get("date") || getTodayJST();
      const raw = await env.RESERVATIONS.get(`res:${date}`);
      const data = raw ? JSON.parse(raw) : {};
      return Response.json({ date, slots: TIME_SLOTS, devices: DEVICES, reservations: data });
    }

    // 予約の登録・キャンセル
    if (url.pathname === "/api/reservations" && request.method === "POST") {
      const body = await request.json();
      const date = body.date || getTodayJST();
      const device = body.device;
      const slot = body.slot;
      const user = (body.user || "").trim();
      const action = body.action; // "book" または "cancel"

      if (!DEVICES.includes(device) || !TIME_SLOTS.includes(slot)) {
        return Response.json({ error: "不正な機器または時間帯です" }, { status: 400 });
      }

      const key = `res:${date}`;
      const raw = await env.RESERVATIONS.get(key);
      const data = raw ? JSON.parse(raw) : {};
      const cellKey = `${device}_${slot}`;

      if (action === "book") {
        if (!user) {
          return Response.json({ error: "名前を入力してください" }, { status: 400 });
        }
        if (data[cellKey]) {
          return Response.json({ error: "すでに予約されています" }, { status: 409 });
        }
        data[cellKey] = { user, bookedAt: new Date().toISOString() };
      } else if (action === "cancel") {
        delete data[cellKey];
      } else {
        return Response.json({ error: "不正な操作です" }, { status: 400 });
      }

      await env.RESERVATIONS.put(key, JSON.stringify(data));
      return Response.json({ ok: true, reservations: data });
    }

    // 予約画面（HTML）を返す
    return new Response(renderHTML(), {
      headers: { "Content-Type": "text/html; charset=UTF-8" }
    });
  }
};

function renderHTML() {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Switch / PC 予約システム</title>
  <style>
    body { font-family: sans-serif; max-width: 720px; margin: 20px auto; padding: 0 12px; background: #f7f8fa; color: #222; }
    h1 { font-size: 1.3rem; margin-bottom: 12px; }
    .bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 16px; background: #fff; padding: 12px; border-radius: 8px; }
    input, button { font-size: 1rem; padding: 8px 12px; border-radius: 6px; border: 1px solid #ccc; }
    button { cursor: pointer; background: #fff; }
    table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; }
    th, td { border: 1px solid #e5e7eb; padding: 10px; text-align: center; }
    th { background: #eef2ff; }
    .free-btn { background: #2563eb; color: #fff; border: none; width: 100%; }
    .booked-box { display: flex; flex-direction: column; gap: 4px; align-items: center; }
    .cancel-btn { font-size: 0.8rem; padding: 4px 8px; background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
  </style>
</head>
<body>
  <h1>Switch / PC 予約表</h1>
  <div class="bar">
    <label>日付: <input type="date" id="dateInput" /></label>
    <label>名前: <input type="text" id="userInput" placeholder="例: 自分 / 父 / 母" /></label>
  </div>
  <div id="tableWrap">読み込み中...</div>

  <script>
    const dateInput = document.getElementById("dateInput");
    const userInput = document.getElementById("userInput");
    const tableWrap = document.getElementById("tableWrap");

    const jstToday = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    dateInput.value = jstToday;
    userInput.value = localStorage.getItem("reserve_user") || "";
    userInput.addEventListener("input", () => localStorage.setItem("reserve_user", userInput.value));

    async function load() {
      const res = await fetch("/api/reservations?date=" + encodeURIComponent(dateInput.value));
      const data = await res.json();
      renderTable(data);
    }

    function renderTable(data) {
      let html = "<table><thead><tr><th>時間</th>";
      for (const dev of data.devices) html += "<th>" + dev + "</th>";
      html += "</tr></thead><tbody>";

      for (const slot of data.slots) {
        html += "<tr><td><strong>" + slot + "</strong></td>";
        for (const dev of data.devices) {
          const item = data.reservations[dev + "_" + slot];
          if (item) {
            html += "<td><div class='booked-box'><span><strong>" + escapeHtml(item.user) + "</strong> 予約済</span>"
              + "<button class='cancel-btn' onclick='act(\"cancel\", \"" + dev + "\", \"" + slot + "\")'>取消</button></div></td>";
          } else {
            html += "<td><button class='free-btn' onclick='act(\"book\", \"" + dev + "\", \"" + slot + "\")'>予約する</button></td>";
          }
        }
        html += "</tr>";
      }
      html += "</tbody></table>";
      tableWrap.innerHTML = html;
    }

    async function act(action, device, slot) {
      const user = userInput.value.trim();
      if (action === "book" && !user) {
        alert("先に名前を入力してください");
        userInput.focus();
        return;
      }
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: dateInput.value, device, slot, user, action })
      });
      const out = await res.json();
      if (!res.ok) {
        alert(out.error || "エラーが発生しました");
      }
      await load();
    }

    function escapeHtml(str) {
      return String(str).replace(/[&<>"']/g, s => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      }[s]));
    }

    dateInput.addEventListener("change", load);
    load();
  </script>
</body>
</html>`;
}
