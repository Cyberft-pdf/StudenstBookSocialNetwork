import express from "express";
import mysql from "mysql2/promise";
import path from "path";
import session from "express-session";


const app = express();
const port = 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    secret: "nejaky_tajny_klic",
    resave: false,
    saveUninitialized: false,
  })
);
const pool = mysql.createPool({
  host: "mysqlstudenti.litv.sssvt.cz",
  user: "steinerovaadela",
  password: "123456",
  database: "4c2_steinerovaadela_db1",
});

app.get("/register", (req, res) => {
  res.sendFile(path.join(process.cwd(), "../Projekt/view/register.html"));
});

app.post("/register", async (req, res) => {
  try {
    const { username, first_name, last_name, age, password } = req.body;

    console.log(req.body);

    if (!username  || !first_name || !last_name  || !age || !password) {
      return res.status(400).send("Vyplň všechna pole.");
    }

    if (Number(age) < 13) {
      return res.status(400).send("Uživatel musí mít alespoň 13 let.");
    }

    await pool.execute(
      `INSERT INTO UserTB (username, first_name, last_name, age, password)
       VALUES (?, ?, ?, ?, ?)`,
      [username, first_name, last_name, age, password]
    );

    res.send("Uživatel byl uložen do databáze.");
  } catch (error) {
    console.error(error);
    res.status(500).send("Chyba při ukládání do databáze.");
  }
});

app.get("/login", (req, res) => {
  res.sendFile(path.join(process.cwd(), "../Projekt/view/login.html"));
});

app.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).send("Vyplň všechna pole.");
    }

    const [rows] = await pool.execute(
      "SELECT * FROM UserTB WHERE username = ?",
      [username]
    );

    if (rows.length === 0) {
      return res.status(400).send("Uživatel neexistuje.");
    }

    const user = rows[0];

    if (password !== user.password) {
      return res.status(400).send("Špatné heslo.");
    }

    // uložíme usera do session
    req.session.user = {
      id: user.id,
      username: user.username,
    };

    res.redirect("/wall");
  } catch (error) {
    console.error(error);
    res.status(500).send("Chyba při přihlášení.");
  }
});

app.get("/wall", (req, res) => {
    res.sendFile(path.join(process.cwd(), "../Projekt/view/wall.html"));
});



app.listen(port, () => {
  console.log(`Server běží na http://localhost:${port}`);
});