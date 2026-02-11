process.env.TZ = "Asia/Tashkent";
const express = require("express");
const path = require("path");
const mongoose = require("mongoose");
require("dotenv").config();
const bodyParser = require("body-parser");
const hbs = require("hbs");
const dayjs = require("dayjs");
const utc = require("dayjs/plugin/utc");
const timezone = require("dayjs/plugin/timezone");

dayjs.extend(utc);
dayjs.extend(timezone);


const app = express();
const PORT = process.env.PORT || 3400;

// MongoDB ulanishiß
mongoose
  .connect(process.env.MONGO_URL)
  .then(() => console.log("✅ MongoDB ga muvaffaqiyatli ulandi"))
  .catch((err) => console.log("❌ MongoDB ulanish xatosi: ", err));

// Ma'lumotlar uchun Schema va Model
const sewingDataSchema = new mongoose.Schema({
  band: String,
  quantity: Number,
  status: String,
  operation: String,
  date: String,
  time: String,
  createdAt: { type: Date, default: Date.now },
});

const SewingData = mongoose.model("SewingData", sewingDataSchema);

// Oylik reytinglar uchun Schema
const monthlyRankingSchema = new mongoose.Schema({
  band: String,
  totalQuantity: Number,
  rank: Number,
  month: String,
  createdAt: { type: Date, default: Date.now },
});

const MonthlyRanking = mongoose.model("MonthlyRanking", monthlyRankingSchema);

// ============ HBS HELPERS ============
hbs.registerHelper("json", function (context) {
  return JSON.stringify(context);
});

hbs.registerHelper("eq", function (a, b) {
  return a === b;
});

hbs.registerHelper("ne", function (a, b) {
  return a !== b;
});

hbs.registerHelper("gte", function (a, b) {
  return a >= b;
});

hbs.registerHelper("lookup", function (obj, key) {
  return obj && obj[key];
});

hbs.registerHelper("maxChartData", function (data) {
  if (!data || data.length === 0) return { band: "-", quantity: 0 };

  let max = data[0];
  for (let i = 1; i < data.length; i++) {
    if (data[i].quantity > max.quantity) {
      max = data[i];
    }
  }
  return max;
});

hbs.registerHelper("divide", function (a, b) {
  if (b === 0) return 0;
  return Math.round((a / b) * 100);
});

hbs.registerHelper("getOrdinal", function (n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
});

hbs.registerHelper("roundNumber", function (num, multiplier) {
  return Math.round(num * multiplier);
});

hbs.registerHelper("formatDate", function (date) {
  if (!date) return "";
  const d = new Date(date);
  return d.toLocaleDateString("uz-UZ", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
});

// Middleware
app.use(express.static(path.join(__dirname, "public")));
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// View engine sozlash
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "hbs");

// Routes
app.get("/", (req, res) => {
  res.redirect("/user");
});

app.get("/user", async (req, res) => {
  try {
    const history = await SewingData.find().sort({ createdAt: -1 }).limit(100);
    res.render("user", {
      title: "Tikuv Nazorati Paneli",
      history: history || [],
    });
  } catch (error) {
    console.error(error);
    res.render("user", {
      title: "Tikuv Nazorati Paneli",
      history: [],
    });
  }
});

app.get("/grafik", async (req, res) => {
  try {
    // Barcha bandlar ro'yxati
    const allBands = [
      "1-band",
      "2-band",
      "3-band",
      "4-band",
      "5-band",
      "6-band",
      "7-band",
      "8-band",
      "9-band",
      "10-band",
      "11-band",
      "12-band",
      "13-band",
      "14-band",
      "Dazmol bandi",
      "Upakovka bandi",
    ];

    // Bugungi sana uchun hisob-kitob
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    // Har bir band uchun ma'lumotlarni yig'amiz
    const bandData = {};
    let totalTikuv = 0;
    let totalDazmol = 0;
    let totalUpakovka = 0;
    let totalAll = 0;

    for (const band of allBands) {
      const data = await SewingData.find({
        band: band,
        status: { $ne: "deleted" },
        createdAt: { $gte: today, $lte: todayEnd },
      });

      const total = data.reduce((sum, item) => sum + item.quantity, 0);
      bandData[band] = total;

      if (band === "Dazmol bandi") {
        totalDazmol += total;
      } else if (band === "Upakovka bandi") {
        totalUpakovka += total;
      } else {
        totalTikuv += total;
      }
      totalAll += total;
    }

    // Tikuv bandlari uchun eng katta qiymatni topamiz
    let maxTikuvQuantity = 0;
    for (let i = 1; i <= 14; i++) {
      const band = `${i}-band`;
      const quantity = bandData[band] || 0;
      if (quantity > maxTikuvQuantity) {
        maxTikuvQuantity = quantity;
      }
    }

    // Agar barcha tikuv qiymatlari 0 bo'lsa, maxTikuvQuantity ni 100 qilib qo'yamiz
    if (maxTikuvQuantity === 0) {
      maxTikuvQuantity = 100;
    }

    // Dazmol va Upakovka uchun eng katta qiymatni topamiz
    const maxSpecialQuantity = Math.max(
      bandData["Dazmol bandi"] || 0,
      bandData["Upakovka bandi"] || 0,
    );

    // Grafikda ko'rsatish uchun umumiy maksimal qiymat
    // Dazmol va Upakovkani maxTikuvQuantity bilan solishtirib, agar juda katta bo'lsa, uni maxTikuvQuantity * 1.5 bilan cheklaymiz
    let maxQuantity = maxTikuvQuantity;
    if (maxSpecialQuantity > maxTikuvQuantity * 1.5) {
      maxQuantity = maxTikuvQuantity * 1.5;
    } else {
      maxQuantity = Math.max(maxTikuvQuantity, maxSpecialQuantity);
    }

    // Maqsadlar
    const dazmolTarget = 10000;
    const upakovkaTarget = 10000;
    const tikuvTarget = 1000;

    // Grafik uchun ma'lumotlarni tayyorlash
    const chartData = allBands.map((band, index) => {
      const quantity = bandData[band] || 0;

      // Ranglarni belgilash
      let color;
      if (band === "Dazmol bandi") {
        color = "#8B5CF6"; // Binafsha rang
      } else if (band === "Upakovka bandi") {
        color = "#06B6D4"; // Havo rang
      } else {
        const colors = [
          "#5EB344",
          "#5EB344",
          "#E0393E",
          "#E0393E",
          "#069CDB",
          "#069CDB",
          "#2A9D8F",
          "#2A9D8F",
          "#F4A261",
          "#F4A261",
          "#E76F51",
          "#E76F51",
          "#E63946",
          "#E63946",
        ];
        color = colors[index % colors.length];
      }

      // Foizni hisoblash (har xil band turlari uchun)
      let percentage;
      let targetPercentage = 0;
      let isSpecial = band === "Dazmol bandi" || band === "Upakovka bandi";

      if (isSpecial) {
        // Dazmol va Upakovka uchun maxQuantity ga nisbatan, lekin maksimal 100%
        percentage =
          maxQuantity > 0 ? Math.min((quantity / maxQuantity) * 100, 100) : 0;
        // Maqsadga nisbatan foiz
        targetPercentage =
          (band === "Dazmol bandi" ? dazmolTarget : upakovkaTarget) > 0
            ? Math.min(
                (quantity /
                  (band === "Dazmol bandi" ? dazmolTarget : upakovkaTarget)) *
                  100,
                150,
              )
            : 0;
      } else {
        // Tikuv bandlari uchun maxQuantity ga nisbatan
        percentage =
          maxQuantity > 0 ? Math.min((quantity / maxQuantity) * 100, 100) : 0;
        // Maqsadga nisbatan foiz
        targetPercentage =
          tikuvTarget > 0 ? Math.min((quantity / tikuvTarget) * 100, 100) : 0;
      }

      return {
        band: band,
        quantity: quantity,
        percentage: Math.round(percentage),
        targetPercentage: Math.round(targetPercentage),
        color: color,
        isTikuv: !band.includes("Dazmol") && !band.includes("Upakovka"),
        isSpecial: isSpecial,
        target:
          band === "Dazmol bandi"
            ? dazmolTarget
            : band === "Upakovka bandi"
              ? upakovkaTarget
              : tikuvTarget,
      };
    });

    // Oylik statistikani hisoblash
    const now = new Date();
    const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const monthlyStats = await SewingData.aggregate([
      {
        $match: {
          createdAt: { $gte: firstDayOfMonth },
          status: { $ne: "deleted" },
        },
      },
      {
        $group: {
          _id: "$band",
          totalQuantity: { $sum: "$quantity" },
          count: { $sum: 1 },
        },
      },
      {
        $sort: { totalQuantity: -1 },
      },
    ]);

    // Oylik reytinglarni olish
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const monthlyRankings = await MonthlyRanking.find({
      month: currentMonth,
    }).sort({ rank: 1 });

    // Reytinglarni band nomi bo'yicha tez kirish uchun obyektga o'tkazamiz
    const monthlyRankingsByBand = {};
    monthlyRankings.forEach((ranking) => {
      monthlyRankingsByBand[ranking.band] = ranking;
    });

    // Eng ko'p tikuv bandini aniqlash (faqat tikuv bandlari orasida)
    const tikuvBandsData = chartData.filter((item) => item.isTikuv);
    let maxBand = { band: "-", quantity: 0 };
    if (tikuvBandsData.length > 0) {
      maxBand = tikuvBandsData.reduce((max, item) =>
        item.quantity > max.quantity ? item : max,
      );
    }

    const todayDate = new Date().toLocaleDateString("uz-UZ", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    res.render("grafik", {
      title: "Tikuv Jarayoni Grafigi",
      chartData: chartData,
      maxQuantity: maxQuantity,
      maxTikuvQuantity: maxTikuvQuantity,
      maxSpecialQuantity: maxSpecialQuantity,
      totalTikuv: totalTikuv,
      totalDazmol: totalDazmol,
      totalUpakovka: totalUpakovka,
      totalAll: totalAll,
      maxBand: maxBand,
      monthlyStats: monthlyStats || [],
      monthlyRankings: monthlyRankings || [],
      monthlyRankingsByBand: monthlyRankingsByBand,
      todayDate: todayDate,
      dazmolTarget: dazmolTarget,
      upakovkaTarget: upakovkaTarget,
      tikuvTarget: tikuvTarget,
    });
  } catch (error) {
    console.error("Grafik sahifasi xatosi:", error);
    res.render("grafik", {
      title: "Tikuv Jarayoni Grafigi",
      chartData: [],
      maxQuantity: 100,
      maxTikuvQuantity: 100,
      maxSpecialQuantity: 100,
      totalTikuv: 0,
      totalDazmol: 0,
      totalUpakovka: 0,
      totalAll: 0,
      maxBand: { band: "-", quantity: 0 },
      monthlyStats: [],
      monthlyRankings: [],
      monthlyRankingsByBand: {},
      todayDate: new Date().toLocaleDateString("uz-UZ"),
      dazmolTarget: 10000,
      upakovkaTarget: 10000,
      tikuvTarget: 1000,
    });
  }
});

app.get("/database", async (req, res) => {
  try {
    // Filter parametrlarini olish
    let { startDate, endDate, band } = req.query;

    // Agar sana tanlanmagan bo'lsa, oxirgi 7 kunni ko'rsatish
    const today = new Date();
    if (!startDate) {
      const weekAgo = new Date(today);
      weekAgo.setDate(weekAgo.getDate() - 7);
      startDate = weekAgo.toISOString().split("T")[0];
    }

    if (!endDate) {
      endDate = today.toISOString().split("T")[0];
    }

    // Sana filterlari uchun Date obyektlari
    const startDateObj = new Date(startDate);
    startDateObj.setHours(0, 0, 0, 0);

    const endDateObj = new Date(endDate);
    endDateObj.setHours(23, 59, 59, 999);

    // Filter obyektini yaratish
    const filter = {
      createdAt: { $gte: startDateObj, $lte: endDateObj },
      status: { $ne: "deleted" },
    };

    // Agar band tanlangan bo'lsa, filterga qo'shamiz
    if (band && band !== "") {
      filter.band = band;
    }

    // Ma'lumotlarni filter asosida olish
    const data = await SewingData.find(filter)
      .sort({ createdAt: -1 })
      .limit(500);

    // Kunlik statistikani hisoblash
    const dailyStats = {
      totalTikuv: 0,
      totalDazmol: 0,
      totalUpakovka: 0,
      totalAll: 0,
      totalBands: 0,
      averagePerDay: 0,
      topBand: null,
    };

    // Har bir band bo'yicha summani hisoblash
    const bandTotals = {};
    const allBands = [
      "1-band",
      "2-band",
      "3-band",
      "4-band",
      "5-band",
      "6-band",
      "7-band",
      "8-band",
      "9-band",
      "10-band",
      "11-band",
      "12-band",
      "13-band",
      "14-band",
      "Dazmol bandi",
      "Upakovka bandi",
    ];

    // Har bir band uchun hisoblash
    for (const bandName of allBands) {
      const bandData = data.filter((item) => item.band === bandName);
      const total = bandData.reduce((sum, item) => sum + item.quantity, 0);
      bandTotals[bandName] = total;

      if (bandName === "Dazmol bandi") {
        dailyStats.totalDazmol += total;
      } else if (bandName === "Upakovka bandi") {
        dailyStats.totalUpakovka += total;
      } else {
        dailyStats.totalTikuv += total;
      }
      dailyStats.totalAll += total;
    }

    // Faol bandlarni hisoblash
    const activeBands = Object.keys(bandTotals).filter(
      (band) => bandTotals[band] > 0,
    );
    dailyStats.totalBands = activeBands.length;

    // Kunlar sonini hisoblash
    const daysDiff =
      Math.ceil((endDateObj - startDateObj) / (1000 * 60 * 60 * 24)) + 1;
    dailyStats.averagePerDay =
      daysDiff > 0 ? Math.round(dailyStats.totalAll / daysDiff) : 0;

    // Eng ko'p ishlagan bandni topish
    let maxQuantity = 0;
    let topBand = null;
    for (const [bandName, quantity] of Object.entries(bandTotals)) {
      if (quantity > maxQuantity) {
        maxQuantity = quantity;
        topBand = { band: bandName, quantity: quantity };
      }
    }
    dailyStats.topBand = topBand;

    // Oylik reytinglarni olish
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const monthlyRankings = await MonthlyRanking.find({
      month: currentMonth,
    }).sort({ rank: 1 });

    // Oylik statistikani hisoblash
    const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthlyData = await SewingData.aggregate([
      {
        $match: {
          createdAt: { $gte: firstDayOfMonth },
          status: { $ne: "deleted" },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          totalSewing: {
            $sum: {
              $cond: [
                { $regexMatch: { input: "$band", regex: /^[0-9]+-band$/ } },
                "$quantity",
                0,
              ],
            },
          },
          totalUpakovka: {
            $sum: {
              $cond: [{ $eq: ["$band", "Upakovka bandi"] }, "$quantity", 0],
            },
          },
          totalDazmol: {
            $sum: {
              $cond: [{ $eq: ["$band", "Dazmol bandi"] }, "$quantity", 0],
            },
          },
          count: { $sum: 1 },
        },
      },
      {
        $sort: { _id: -1 },
      },
    ]);

    // Tanlangan sanani formatlash
    let selectedDateText = "";
    if (startDate === endDate) {
      const dateObj = new Date(startDate);
      selectedDateText = dateObj.toLocaleDateString("uz-UZ", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    } else {
      const startObj = new Date(startDate);
      const endObj = new Date(endDate);
      selectedDateText = `${startObj.toLocaleDateString("uz-UZ", {
        day: "numeric",
        month: "short",
      })} - ${endObj.toLocaleDateString("uz-UZ", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })}`;
    }

    res.render("database", {
      title: "Ma'lumotlar Bazasi",
      data: data || [],
      monthlyData: monthlyData || [],
      monthlyRankings: monthlyRankings || [],
      currentMonth: currentMonth,
      startDate: startDate,
      endDate: endDate,
      selectedBand: band || "",
      selectedDate: selectedDateText,
      dailyStats: dailyStats,
    });
  } catch (error) {
    console.error(error);
    res.render("database", {
      title: "Ma'lumotlar Bazasi",
      data: [],
      monthlyData: [],
      monthlyRankings: [],
      currentMonth: new Date().toLocaleDateString("uz-UZ", {
        year: "numeric",
        month: "2-digit",
      }),
      startDate: new Date(new Date().setDate(new Date().getDate() - 7))
        .toISOString()
        .split("T")[0],
      endDate: new Date().toISOString().split("T")[0],
      selectedBand: "",
      selectedDate: "Oxirgi 7 kun",
      dailyStats: {
        totalTikuv: 0,
        totalDazmol: 0,
        totalUpakovka: 0,
        totalAll: 0,
        totalBands: 0,
        averagePerDay: 0,
        topBand: null,
      },
    });
  }
});

// API endpoints
app.post("/api/add", async (req, res) => {
  try {
    const { band, quantity } = req.body;

    const now = dayjs().tz("Asia/Tashkent"); // Tashkent vaqtini oladi
    const date = now.format("YYYY-MM-DD"); // 2026-02-11
    const time = now.format("HH:mm"); // 14:35

    const newData = new SewingData({
      band: band,
      quantity: parseInt(quantity),
      status: "added",
      operation: "Yangi ish qo'shildi",
      date: date,
      time: time,
    });

    await newData.save();

    res.json({
      success: true,
      message: "Ma'lumot muvaffaqiyatli saqlandi",
      data: newData,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Saqlashda xatolik yuz berdi",
    });
  }
});

app.put("/api/update/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { quantity } = req.body;

    const now = new Date();
    const time = now.toLocaleTimeString("uz-UZ", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const date = now.toLocaleDateString("uz-UZ", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const updatedData = await SewingData.findByIdAndUpdate(
      id,
      {
        quantity: parseInt(quantity),
        status: "updated",
        operation: "Miqdor yangilandi",
        date: date,
        time: time,
      },
      { new: true },
    );

    res.json({
      success: true,
      message: "Ma'lumot muvaffaqiyatli yangilandi",
      data: updatedData,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Yangilashda xatolik yuz berdi",
    });
  }
});

app.delete("/api/delete/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const now = new Date();
    const time = now.toLocaleTimeString("uz-UZ", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const date = now.toLocaleDateString("uz-UZ", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const deletedData = await SewingData.findByIdAndUpdate(
      id,
      {
        status: "deleted",
        operation: "O'chirildi",
        date: date,
        time: time,
      },
      { new: true },
    );

    res.json({
      success: true,
      message: "Ma'lumot muvaffaqiyatli o'chirildi",
      data: deletedData,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "O'chirishda xatolik yuz berdi",
    });
  }
});

app.get("/api/data", async (req, res) => {
  try {
    const data = await SewingData.find().sort({ createdAt: -1 });
    res.json({
      success: true,
      data: data,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Ma'lumotlarni olishda xatolik",
    });
  }
});

// Grafik uchun API
app.get("/api/grafik-data", async (req, res) => {
  try {
    const allBands = [
      "1-band",
      "2-band",
      "3-band",
      "4-band",
      "5-band",
      "6-band",
      "7-band",
      "8-band",
      "9-band",
      "10-band",
      "11-band",
      "12-band",
      "13-band",
      "14-band",
      "Dazmol bandi",
      "Upakovka bandi",
    ];

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const bandData = {};
    let totalTikuv = 0;
    let totalDazmol = 0;
    let totalUpakovka = 0;

    for (const band of allBands) {
      const data = await SewingData.find({
        band: band,
        status: { $ne: "deleted" },
        createdAt: { $gte: today, $lte: todayEnd },
      });

      const total = data.reduce((sum, item) => sum + item.quantity, 0);
      bandData[band] = total;

      if (band === "Dazmol bandi") {
        totalDazmol += total;
      } else if (band === "Upakovka bandi") {
        totalUpakovka += total;
      } else {
        totalTikuv += total;
      }
    }

    // Tikuv bandlari uchun eng katta qiymatni topish
    let maxTikuvQuantity = 0;
    for (let i = 1; i <= 14; i++) {
      const band = `${i}-band`;
      const quantity = bandData[band] || 0;
      if (quantity > maxTikuvQuantity) {
        maxTikuvQuantity = quantity;
      }
    }

    if (maxTikuvQuantity === 0) {
      maxTikuvQuantity = 100;
    }

    // Dazmol va Upakovka uchun eng katta qiymatni topish
    const maxSpecialQuantity = Math.max(
      bandData["Dazmol bandi"] || 0,
      bandData["Upakovka bandi"] || 0,
    );

    // Grafikda ko'rsatish uchun umumiy maksimal qiymat
    let maxQuantity = maxTikuvQuantity;
    if (maxSpecialQuantity > maxTikuvQuantity * 1.5) {
      maxQuantity = maxTikuvQuantity * 1.5;
    } else {
      maxQuantity = Math.max(maxTikuvQuantity, maxSpecialQuantity);
    }

    // Maqsadlar
    const dazmolTarget = 10000;
    const upakovkaTarget = 10000;
    const tikuvTarget = 1000;

    const chartData = allBands.map((band, index) => {
      const quantity = bandData[band] || 0;

      let color;
      if (band === "Dazmol bandi") {
        color = "#8B5CF6";
      } else if (band === "Upakovka bandi") {
        color = "#06B6D4";
      } else {
        const colors = [
          "#5EB344",
          "#FCB72A",
          "#F8821A",
          "#E0393E",
          "#963D97",
          "#069CDB",
          "#2A9D8F",
          "#457B9D",
          "#E9C46A",
          "#F4A261",
          "#E76F51",
          "#264653",
          "#2A9D8F",
          "#E63946",
        ];
        color = colors[index % colors.length];
      }

      // Foizni hisoblash
      let percentage;
      let targetPercentage = 0;
      let isSpecial = band === "Dazmol bandi" || band === "Upakovka bandi";

      if (isSpecial) {
        percentage =
          maxQuantity > 0 ? Math.min((quantity / maxQuantity) * 100, 100) : 0;
        targetPercentage =
          (band === "Dazmol bandi" ? dazmolTarget : upakovkaTarget) > 0
            ? Math.min(
                (quantity /
                  (band === "Dazmol bandi" ? dazmolTarget : upakovkaTarget)) *
                  100,
                150,
              )
            : 0;
      } else {
        percentage =
          maxQuantity > 0 ? Math.min((quantity / maxQuantity) * 100, 100) : 0;
        targetPercentage =
          tikuvTarget > 0 ? Math.min((quantity / tikuvTarget) * 100, 100) : 0;
      }

      return {
        band: band,
        quantity: quantity,
        percentage: Math.round(percentage),
        targetPercentage: Math.round(targetPercentage),
        color: color,
        isTikuv: !band.includes("Dazmol") && !band.includes("Upakovka"),
        isSpecial: isSpecial,
        target:
          band === "Dazmol bandi"
            ? dazmolTarget
            : band === "Upakovka bandi"
              ? upakovkaTarget
              : tikuvTarget,
      };
    });

    res.json({
      success: true,
      chartData: chartData,
      maxQuantity: maxQuantity,
      maxTikuvQuantity: maxTikuvQuantity,
      maxSpecialQuantity: maxSpecialQuantity,
      totalTikuv: totalTikuv,
      totalDazmol: totalDazmol,
      totalUpakovka: totalUpakovka,
      totalAll: totalTikuv + totalDazmol + totalUpakovka,
      dazmolTarget: dazmolTarget,
      upakovkaTarget: upakovkaTarget,
      tikuvTarget: tikuvTarget,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Grafik ma'lumotlarini olishda xatolik",
    });
  }
});

// Sana filteri uchun API
app.get("/api/filter-data", async (req, res) => {
  try {
    const { startDate, endDate, band } = req.query;

    // Filter obyektini yaratish
    const filter = { status: { $ne: "deleted" } };

    // Sana filteri
    if (startDate && endDate) {
      const startDateObj = new Date(startDate);
      startDateObj.setHours(0, 0, 0, 0);

      const endDateObj = new Date(endDate);
      endDateObj.setHours(23, 59, 59, 999);

      filter.createdAt = { $gte: startDateObj, $lte: endDateObj };
    }

    // Band filteri
    if (band && band !== "") {
      filter.band = band;
    }

    const data = await SewingData.find(filter).sort({ createdAt: -1 });

    res.json({
      success: true,
      data: data,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Filter ma'lumotlarini olishda xatolik",
    });
  }
});

// Oylik reytinglarni yangilash
async function updateMonthlyRankings() {
  try {
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    await MonthlyRanking.deleteMany({ month: currentMonth });

    const monthlyStats = await SewingData.aggregate([
      {
        $match: {
          createdAt: { $gte: firstDayOfMonth },
          status: { $ne: "deleted" },
        },
      },
      {
        $group: {
          _id: "$band",
          totalQuantity: { $sum: "$quantity" },
        },
      },
      {
        $sort: { totalQuantity: -1 },
      },
    ]);

    const sewingBands = monthlyStats.filter(
      (stat) =>
        stat._id.includes("band") &&
        !stat._id.includes("Dazmol") &&
        !stat._id.includes("Upakovka"),
    );

    const topThree = sewingBands.slice(0, 3);

    for (let i = 0; i < topThree.length; i++) {
      await MonthlyRanking.create({
        band: topThree[i]._id,
        totalQuantity: topThree[i].totalQuantity,
        rank: i + 1,
        month: currentMonth,
      });
    }

    console.log(
      `✅ Oylik reytinglar yangilandi: ${topThree.map((b) => b._id).join(", ")}`,
    );
  } catch (error) {
    console.error("Reytinglarni yangilashda xatolik:", error);
  }
}

app.post("/api/update-rankings", async (req, res) => {
  try {
    await updateMonthlyRankings();

    res.json({
      success: true,
      message: "Oylik reytinglar yangilandi",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Reytinglarni yangilashda xatolik",
    });
  }
});

// Har kuni tungi 12:00 da reytinglarni yangilash
setInterval(async () => {
  const now = new Date();
  if (now.getHours() === 0 && now.getMinutes() === 0) {
    const today = new Date();
    const lastDayOfMonth = new Date(
      today.getFullYear(),
      today.getMonth() + 1,
      0,
    );
    if (today.getDate() === lastDayOfMonth.getDate()) {
      await updateMonthlyRankings();
      console.log("Oylik reytinglar avtomatik yangilandi");
    }
  }
}, 60000);

app.listen(PORT, () => {
  console.log(`🚀 Server http://localhost:${PORT} da ishga tushdi`);
});
