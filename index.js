import Express from 'express';
import Cors from 'cors';
import { Sequelize, DataTypes } from 'sequelize';

// 1. Configuração do Banco de Dados SQLite
const db = new Sequelize({
    dialect: 'sqlite',
    storage: './blog_database.sqlite'
});

// --- MODELOS DAS TABELAS ---

// Modelo de Notícias
const News = db.define('News', {
    title: { type: DataTypes.STRING, allowNull: false },
    category: { type: DataTypes.STRING, defaultValue: 'Geral' },
    description: { type: DataTypes.TEXT },
    date: { type: DataTypes.STRING },
    imageUrl: { type: DataTypes.STRING },
    newsUrl: { type: DataTypes.STRING }
});

// Modelo de Posts do Blog (Necessário para o Blog.jsx)
const Post = db.define('Post', {
    title: { type: DataTypes.STRING, allowNull: false },
    description: { type: DataTypes.TEXT },
    date: { type: DataTypes.STRING },
    imageUrl: { type: DataTypes.STRING }
});

// Modelo do Usuário (Para o Note e Comentários)
const User = db.define('User', {
    username: { type: DataTypes.STRING, allowNull: false, unique: true },
    password: { type: DataTypes.STRING, allowNull: false }
});

// Modelo das Anotações Pessoais
const Note = db.define('Note', {
    title: { type: DataTypes.STRING, allowNull: false },
    content: { type: DataTypes.TEXT },
    date: { type: DataTypes.STRING },
    userId: { type: DataTypes.INTEGER, allowNull: false }
});

// Modelo de Comentários (Serve tanto para Notícias quanto para Posts do Blog)
const Comment = db.define('Comment', {
    content: { type: DataTypes.TEXT, allowNull: false },
    date: { type: DataTypes.STRING },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    username: { type: DataTypes.STRING, allowNull: false }, // Salva o nome para exibir fácil
    targetType: { type: DataTypes.STRING, allowNull: false }, // 'news' ou 'post'
    targetId: { type: DataTypes.INTEGER, allowNull: false }   // ID da notícia ou do post
});

// Sincroniza o banco de dados (alter: true atualiza tabelas existentes sem apagar dados)
db.sync({ alter: true });

const api = Express();

api.use(Cors());
api.use(Express.json());
api.use(Express.urlencoded({ extended: true }));

function extractDirectImageUrl(url) {
    if (!url) return '';
    if (url.includes('google.com/imgres')) {
        try {
            const urlParams = new URLSearchParams(url.split('?')[1]);
            const imgurl = urlParams.get('imgurl');
            if (imgurl) return decodeURIComponent(imgurl);
        } catch (e) {
            console.error("Erro ao converter URL:", e);
        }
    }
    return url;
}

// ==========================================
// 2. ROTAS DO SISTEMA DE USUÁRIOS E NOTE
// ==========================================

api.post('/register', async (req, res) => {
    const { username, password } = req.body;
    const cleanUser = username ? String(username).trim() : '';
    const cleanPass = password ? String(password).trim() : '';

    if (!cleanUser || !cleanPass) {
        return res.status(400).json({ error: 'Usuário e senha são obrigatórios' });
    }

    try {
        const existingUser = await User.findOne({ where: { username: cleanUser } });
        if (existingUser) {
            return res.status(400).json({ error: 'Nome de usuário já está em uso' });
        }

        const newUser = await User.create({ username: cleanUser, password: cleanPass });
        res.status(201).json({ id: newUser.id, username: newUser.username });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao cadastrar usuário' });
    }
});

api.post('/user-login', async (req, res) => {
    const { username, password } = req.body;
    const cleanUser = username ? String(username).trim() : '';
    const cleanPass = password ? String(password).trim() : '';

    try {
        const user = await User.findOne({ where: { username: cleanUser, password: cleanPass } });
        if (user) {
            return res.json({ id: user.id, username: user.username });
        } else {
            return res.status(401).json({ error: 'Usuário ou senha incorretos' });
        }
    } catch (err) {
        res.status(500).json({ error: 'Erro ao realizar login' });
    }
});

api.get('/notes/user/:userId', async (req, res) => {
    try {
        const notes = await Note.findAll({ 
            where: { userId: req.params.userId },
            order: [['id', 'DESC']] 
        });
        res.json(notes);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar anotações' });
    }
});

api.post('/notes', async (req, res) => {
    const { title, content, date, userId } = req.body;

    if (!userId || !title) {
        return res.status(400).json({ error: 'Dados incompletos' });
    }

    try {
        const newNote = await Note.create({ title, content, date, userId });
        res.status(201).json(newNote);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao salvar anotação' });
    }
});

api.delete('/notes/:id/user/:userId', async (req, res) => {
    try {
        const deletedCount = await Note.destroy({ 
            where: { id: req.params.id, userId: req.params.userId } 
        });
        if (deletedCount > 0) {
            res.status(200).send('Anotação deletada');
        } else {
            res.status(404).send('Anotação não encontrada ou sem permissão');
        }
    } catch (err) {
        res.status(500).json({ error: 'Erro ao excluir anotação' });
    }
});

// ==========================================
// 3. ROTAS DE COMENTÁRIOS (NOTÍCIAS E BLOG)
// ==========================================

// Buscar todos os comentários (ou filtrar por tipo)
api.get('/comments', async (req, res) => {
    try {
        const comments = await Comment.findAll({ order: [['id', 'ASC']] });
        res.json(comments);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar comentários' });
    }
});

// Criar comentário (Apenas usuários logados)
api.post('/comments', async (req, res) => {
    const { content, userId, username, targetType, targetId } = req.body;

    if (!userId || !username || !content || !targetType || !targetId) {
        return res.status(400).json({ error: 'Dados incompletos para comentar' });
    }

    try {
        // Verifica se o usuário realmente existe no banco
        const userExists = await User.findByPk(userId);
        if (!userExists) {
            return res.status(401).json({ error: 'Usuário inválido ou não autenticado' });
        }

        const newComment = await Comment.create({
            content: String(content).trim(),
            date: new Date().toISOString(),
            userId,
            username: userExists.username,
            targetType, // 'news' ou 'post'
            targetId
        });
        res.status(201).json(newComment);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao salvar comentário' });
    }
});

// Deletar comentário (Autor do comentário ou Admin)
api.delete('/comments/:id', async (req, res) => {
    const { userId, adminPassword } = req.body;

    try {
        const comment = await Comment.findByPk(req.params.id);
        if (!comment) {
            return res.status(404).json({ error: 'Comentário não encontrado' });
        }

        const isOwner = userId && Number(comment.userId) === Number(userId);
        const isAdmin = adminPassword && String(adminPassword).trim() === "admin123";

        if (!isOwner && !isAdmin) {
            return res.status(403).json({ error: 'Sem permissão para excluir este comentário' });
        }

        await comment.destroy();
        res.status(200).send('Comentário excluído');
    } catch (err) {
        res.status(500).json({ error: 'Erro ao excluir comentário' });
    }
});

// ==========================================
// 4. ROTAS DAS NOTÍCIAS E BLOG (ADMIN)
// ==========================================

api.post('/login', (req, res) => {
    const inputPassword = req.body && req.body.password ? String(req.body.password).trim() : '';

    if (inputPassword === "admin123") {
        return res.status(200).json({ success: true, message: 'Autenticado com sucesso' });
    } else {
        return res.status(401).json({ success: false, message: 'Senha incorreta' });
    }
});

// --- NOTÍCIAS ---
api.get('/news', async (req, res) => {
    try {
        const newsList = await News.findAll({ order: [['id', 'DESC']] });
        res.json(newsList);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar notícias' });
    }
});

api.post('/news', async (req, res) => {
    const { title, category, description, date, imageUrl, newsUrl, password } = req.body;

    if (String(password).trim() !== "admin123") {
        return res.status(401).json({ error: "Acesso negado: Senha incorreta" });
    }

    try {
        const cleanImageUrl = extractDirectImageUrl(imageUrl);
        const newNews = await News.create({ 
            title, 
            category: category || 'Geral', 
            description, 
            date, 
            imageUrl: cleanImageUrl, 
            newsUrl 
        });
        res.status(201).json(newNews);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao criar notícia' });
    }
});

api.delete('/news/:id', async (req, res) => {
    const { password } = req.body;

    if (String(password).trim() !== "admin123") {
        return res.status(401).json({ error: "Acesso negado: Senha incorreta" });
    }

    try {
        const deletedCount = await News.destroy({ where: { id: req.params.id } });
        if (deletedCount > 0) {
            await Comment.destroy({ where: { targetType: 'news', targetId: req.params.id } });
            res.status(200).send('Notícia deletada com sucesso');
        } else {
            res.status(404).send('Notícia não encontrada');
        }
    } catch (err) {
        res.status(500).json({ error: 'Erro ao deletar notícia' });
    }
});

// --- POSTS DO BLOG ---
api.get('/posts', async (req, res) => {
    try {
        const posts = await Post.findAll({ order: [['id', 'DESC']] });
        res.json(posts);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar posts' });
    }
});

api.post('/posts', async (req, res) => {
    const { title, description, date, imageUrl, password } = req.body;

    if (String(password).trim() !== "admin123") {
        return res.status(401).json({ error: "Acesso negado: Senha incorreta" });
    }

    try {
        const cleanImageUrl = extractDirectImageUrl(imageUrl);
        const newPost = await Post.create({
            title,
            description,
            date,
            imageUrl: cleanImageUrl
        });
        res.status(201).json(newPost);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao criar post' });
    }
});

api.delete('/posts/:id', async (req, res) => {
    const { password } = req.body;

    if (String(password).trim() !== "admin123") {
        return res.status(401).json({ error: "Acesso negado: Senha incorreta" });
    }

    try {
        const deletedCount = await Post.destroy({ where: { id: req.params.id } });
        if (deletedCount > 0) {
            await Comment.destroy({ where: { targetType: 'post', targetId: req.params.id } });
            res.status(200).send('Post deletado com sucesso');
        } else {
            res.status(404).send('Post não encontrado');
        }
    } catch (err) {
        res.status(500).json({ error: 'Erro ao deletar post' });
    }
});

api.listen(3000, () => {
    console.log('🚀 Servidor rodando na porta 3000');
});