import express from "express";
import mysql from "mysql2/promise";
import path from "path";
import session from "express-session";
import bcrypt from "bcrypt";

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

app.get("/", (req, res) => {
  res.redirect("/login");
});

app.get("/register", (req, res) => {
  res.sendFile(path.join(process.cwd(), "../Projekt/view/register.html"));
});

app.post("/register", async (req, res) => {
  try {
    const { username, first_name, last_name, age, password } = req.body;

    if (!username || !first_name || !last_name || !age || !password) {
      return res.status(400).send("Vyplň všechna pole.");
    }

    if (Number(age) < 13) {
      return res.status(400).send("Uživatel musí mít alespoň 13 let.");
    }

    const [existingUsers] = await pool.execute(
      "SELECT id FROM UserTB WHERE username = ?",
      [username]
    );

    if (existingUsers.length > 0) {
      return res.status(400).send("Toto uživatelské jméno už existuje.");
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await pool.execute(
      `INSERT INTO UserTB (username, first_name, last_name, age, password)
       VALUES (?, ?, ?, ?, ?)`,
      [username, first_name, last_name, age, hashedPassword]
    );



    res.redirect("/login");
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

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
    return res.status(400).send("Špatné heslo.");
    }

    req.session.user = {
      id: user.id,
      username: user.username,
      first_name: user.first_name,
      last_name: user.last_name,
    };

    res.redirect("/wall");
  } catch (error) {
    console.error(error);
    res.status(500).send("Chyba při přihlášení.");
  }
});

app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/login");
  });
});

app.post("/posts", async (req, res) => {
  try {
    if (!req.session.user) {
      return res.redirect("/login");
    }

    const { title, content } = req.body;

    if (!title || !content) {
      return res.status(400).send("Vyplň nadpis i text.");
    }

    await pool.execute(
      `INSERT INTO PostTB (user_id, title, content, created_at, updated_at)
       VALUES (?, ?, ?, NOW(), NOW())`,
      [req.session.user.id, title, content]
    );

    res.redirect("/wall");
  } catch (error) {
    console.error(error);
    res.status(500).send("Chyba při přidání příspěvku.");
  }
});
app.get("/wall", (req, res) => {
  if (!req.session.user) {
    return res.redirect("/login");
  }

  res.sendFile(path.join(process.cwd(), "../Projekt/view/wall.html"));
});
app.get("/api/posts/:id/likes", async (req, res) => {
  try {
    const postId = req.params.id;

    const [likes] = await pool.execute(
      `
      SELECT 
        users.first_name,
        users.last_name,
        users.username,
        post_likesTB.created_at
      FROM post_likesTB
      JOIN UserTB users ON post_likesTB.user_id = users.id
      WHERE post_likesTB.post_id = ?
      ORDER BY post_likesTB.created_at DESC
      `,
      [postId]
    );

    res.json(likes);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Chyba při načítání lajků." });
  }
});




app.get("/api/posts", async (req, res) => {
  const [posts] = await pool.execute(`
    SELECT 
      posts.id,
      posts.title,
      posts.content,
      posts.created_at,
      users.username,
      users.first_name,
      users.last_name,
      COUNT(likesTbl.id) AS likes_count
    FROM PostTB posts
    JOIN UserTB users ON posts.user_id = users.id
    LEFT JOIN post_likesTB likesTbl ON posts.id = likesTbl.post_id
    GROUP BY posts.id
    ORDER BY posts.created_at DESC
  `);

  res.json(posts);
});





app.post("/posts/:id/comments", async (req, res) => {
  try {
    if (!req.session.user) {
      return res.redirect("/login");
    }

    const postId = req.params.id;
    const userId = req.session.user.id;
    const { content } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).send("Komentář nesmí být prázdný.");
    }

    await pool.execute(
      `INSERT INTO commentsTB (post_id, user_id, content, created_at)
       VALUES (?, ?, ?, NOW())`,
      [postId, userId, content.trim()]
    );

    res.redirect("/wall");
  } catch (error) {
    console.error(error);
    res.status(500).send("Chyba při přidání komentáře.");
  }
});




app.get("/api/me", (req, res) => {
  if (!req.session.user) {
    return res.json({ user: null });
  }

  res.json({
    user: {
      id: req.session.user.id,
      username: req.session.user.username,
      first_name: req.session.user.first_name,
      last_name: req.session.user.last_name,
    },
  });
});




app.get("/api/posts/:id/comments", async (req, res) => {
  try {
    const postId = req.params.id;

    const [comments] = await pool.execute(
      `
      SELECT 
        commentsTB.content,
        commentsTB.created_at,
        users.first_name,
        users.last_name,
        users.username
      FROM commentsTB
      JOIN UserTB users ON commentsTB.user_id = users.id
      WHERE commentsTB.post_id = ?
      ORDER BY commentsTB.created_at DESC
      `,
      [postId]
    );

    res.json(comments);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Chyba při načítání komentářů." });
  }
});

app.get("/users", (req, res) => {
  if (!req.session.user) {
    return res.redirect("/login");
  }

  res.sendFile(path.join(process.cwd(), "../Projekt/view/users.html"));
});



app.get("/api/users", async (req, res) => {
  try {
    if (!req.session.user) {
      return res.status(401).json({ error: "Nepřihlášený uživatel." });
    }

    const [users] = await pool.execute(`
      SELECT
        UserTB.id,
        UserTB.username,
        UserTB.first_name,
        UserTB.last_name,
        UserTB.age,
        COUNT(PostTB.id) AS posts_count
      FROM UserTB
      LEFT JOIN PostTB ON UserTB.id = PostTB.user_id
      GROUP BY UserTB.id, UserTB.username, UserTB.first_name, UserTB.last_name, UserTB.age
      ORDER BY UserTB.last_name ASC, UserTB.first_name ASC
    `);

    res.json(users);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Chyba při načítání uživatelů." });
  }
});




app.get("/users/:id", (req, res) => {
  if (!req.session.user) {
    return res.redirect("/login");
  }

  res.sendFile(path.join(process.cwd(), "../Projekt/view/user-detail.html"));
});




app.get("/api/users/:id", async (req, res) => {
  try {
    if (!req.session.user) {
      return res.status(401).json({ error: "Nepřihlášený uživatel." });
    }

    const userId = req.params.id;

    const [userRows] = await pool.execute(
      "SELECT id, username, first_name, last_name, age FROM UserTB WHERE id = ?",
      [userId]
    );

    if (userRows.length === 0) {
      return res.status(404).json({ error: "Uživatel nebyl nalezen." });
    }

    const user = userRows[0];

    const [ownPosts] = await pool.execute(
      `
      SELECT 
        posts.id,
        posts.title,
        posts.content,
        posts.created_at,
        author.username,
        author.first_name,
        author.last_name,
        COUNT(likesTbl.id) AS likes_count
      FROM PostTB posts
      JOIN UserTB author ON posts.user_id = author.id
      LEFT JOIN post_likesTB likesTbl ON posts.id = likesTbl.post_id
      WHERE posts.user_id = ?
      GROUP BY posts.id, posts.title, posts.content, posts.created_at,
               author.username, author.first_name, author.last_name
      ORDER BY posts.created_at DESC
      `,
      [userId]
    );

    const [relatedPosts] = await pool.execute(
      `
      SELECT DISTINCT
        posts.id,
        posts.title,
        posts.content,
        posts.created_at,
        author.username,
        author.first_name,
        author.last_name,
        (
          SELECT COUNT(*)
          FROM post_likesTB pl
          WHERE pl.post_id = posts.id
        ) AS likes_count
      FROM PostTB posts
      JOIN UserTB author ON posts.user_id = author.id
      LEFT JOIN post_likesTB likesTbl ON posts.id = likesTbl.post_id
      LEFT JOIN commentsTB comments ON posts.id = comments.post_id
      WHERE (likesTbl.user_id = ? OR comments.user_id = ?)
        AND posts.user_id != ?
      ORDER BY posts.created_at DESC
      `,
      [userId, userId, userId]
    );

    res.json({
      user,
      ownPosts,
      relatedPosts,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Chyba při načítání detailu uživatele." });
  }
});


app.get("/users", (req, res) => {
  if (!req.session.user) {
    return res.redirect("/login");
  }

  res.sendFile(path.join(process.cwd(), "../Projekt/view/users.html"));
});

app.get("/users/:id", (req, res) => {
  if (!req.session.user) {
    return res.redirect("/login");
  }

  res.sendFile(path.join(process.cwd(), "../Projekt/view/user-detail.html"));
});




app.listen(port, () => {
  console.log(`Server běží na http://localhost:${port}`);
});