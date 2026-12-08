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

// Modelo de Posts do Blog
const Post = db.define('Post', {
    title: { type: DataTypes.STRING, allowNull: false },
    description: { type: DataTypes.TEXT },
    date: { type: DataTypes.STRING },
    imageUrl: { type: DataTypes.STRING }
});

// Modelo de Posts da Comunidade (Estilo Reddit)
const CommunityPost = db.define('CommunityPost', {
    title: { type: DataTypes.STRING, allowNull: false },
    content: { type: DataTypes.TEXT },
    topic: { type: DataTypes.STRING, defaultValue: 'Geral' },
    imageUrl: { type: DataTypes.STRING },
    date: { type: DataTypes.STRING },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    username: { type: DataTypes.STRING, allowNull: false },
    userAvatar: { type: DataTypes.STRING }
});

// Modelo do Usuário
const User = db.define('User', {
    username: { type: DataTypes.STRING, allowNull: false, unique: true },
    password: { type: DataTypes.STRING, allowNull: false },
    avatarUrl: { type: DataTypes.STRING },
    bio: { type: DataTypes.TEXT, defaultValue: '' }
});

// Modelo das Anotações Pessoais (Vinculadas ao Usuário)
const Note = db.define('Note', {
    title: { type: DataTypes.STRING, allowNull: false },
    content: { type: DataTypes.TEXT },
    date: { type: DataTypes.STRING },
    userId: { type: DataTypes.INTEGER, allowNull: false }
});

// Modelo de Comentários (Serve para Notícias, Posts do Blog e Comunidade)
const Comment = db.define('Comment', {
    content: { type: DataTypes.TEXT, allowNull: false },
    date: { type: DataTypes.STRING },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    username: { type: DataTypes.STRING, allowNull: false },
    userAvatar: { type: DataTypes.STRING },
    targetType: { type: DataTypes.STRING, allowNull: false }, // 'news', 'post' ou 'community'
    targetId: { type: DataTypes.INTEGER, allowNull: false }
});

// Sincroniza o banco de dados
db.sync({ alter: true });

const api = Express();

api.use(Cors());
api.use(Express.json());
api.use(Express.urlencoded({ extended: true }));

// Função auxiliar para URLs do Google Imagens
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
// 2. ROTAS DO SISTEMA DE USUÁRIOS, PERFIL E NOTE
// ==========================================

// Cadastro de novos usuários com Foto de Perfil
api.post('/register', async (req, res) => {
    const { username, password, avatarUrl } = req.body;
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

        const defaultAvatar = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(cleanUser)}`;
        const cleanAvatar = avatarUrl && String(avatarUrl).trim()
            ? extractDirectImageUrl(String(avatarUrl).trim())
            : defaultAvatar;

        const newUser = await User.create({
            username: cleanUser,
            password: cleanPass,
            avatarUrl: cleanAvatar,
            bio: ''
        });

        res.status(201).json({
            id: newUser.id,
            username: newUser.username,
            avatarUrl: newUser.avatarUrl,
            bio: newUser.bio,
            createdAt: newUser.createdAt
        });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao cadastrar usuário' });
    }
});

// Login do Usuário Individual
api.post('/user-login', async (req, res) => {
    const { username, password } = req.body;
    const cleanUser = username ? String(username).trim() : '';
    const cleanPass = password ? String(password).trim() : '';

    try {
        const user = await User.findOne({ where: { username: cleanUser, password: cleanPass } });
        if (user) {
            const fallbackAvatar = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(user.username)}`;
            return res.json({
                id: user.id,
                username: user.username,
                avatarUrl: user.avatarUrl || fallbackAvatar,
                bio: user.bio || '',
                createdAt: user.createdAt
            });
        } else {
            return res.status(401).json({ error: 'Usuário ou senha incorretos' });
        }
    } catch (err) {
        res.status(500).json({ error: 'Erro ao realizar login' });
    }
});

// Buscar perfil público por username
api.get('/users/:username', async (req, res) => {
    try {
        const user = await User.findOne({
            where: { username: req.params.username },
            attributes: ['id', 'username', 'avatarUrl', 'bio', 'createdAt']
        });

        if (!user) {
            return res.status(404).json({ error: 'Usuário não encontrado' });
        }

        const userPosts = await CommunityPost.findAll({
            where: { userId: user.id },
            order: [['id', 'DESC']]
        });

        const commentsCount = await Comment.count({
            where: { userId: user.id }
        });

        res.json({
            user,
            posts: userPosts,
            commentsCount
        });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao carregar perfil do usuário' });
    }
});

// Editar perfil do próprio usuário (Nome, Senha, Foto, Descrição)
api.put('/users/:id', async (req, res) => {
    const { currentPassword, newUsername, newPassword, avatarUrl, bio } = req.body;

    try {
        const user = await User.findByPk(req.params.id);
        if (!user) {
            return res.status(404).json({ error: 'Usuário não encontrado' });
        }

        if (!currentPassword || String(currentPassword).trim() !== user.password) {
            return res.status(401).json({ error: 'Senha atual incorreta' });
        }

        const cleanNewUser = newUsername ? String(newUsername).trim() : user.username;
        if (!cleanNewUser) {
            return res.status(400).json({ error: 'O nome de usuário não pode ficar vazio' });
        }

        if (cleanNewUser !== user.username) {
            const exists = await User.findOne({ where: { username: cleanNewUser } });
            if (exists) {
                return res.status(400).json({ error: 'Este nome de usuário já está em uso' });
            }
        }

        const cleanAvatar = avatarUrl && String(avatarUrl).trim()
            ? extractDirectImageUrl(String(avatarUrl).trim())
            : user.avatarUrl;

        user.username = cleanNewUser;
        if (newPassword && String(newPassword).trim()) {
            user.password = String(newPassword).trim();
        }
        user.avatarUrl = cleanAvatar;
        user.bio = bio !== undefined ? String(bio).trim() : user.bio;

        await user.save();

        await CommunityPost.update(
            { username: user.username, userAvatar: user.avatarUrl },
            { where: { userId: user.id } }
        );
        await Comment.update(
            { username: user.username, userAvatar: user.avatarUrl },
            { where: { userId: user.id } }
        );

        res.json({
            id: user.id,
            username: user.username,
            avatarUrl: user.avatarUrl,
            bio: user.bio,
            createdAt: user.createdAt
        });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao atualizar perfil' });
    }
});

// Deletar conta do próprio usuário
api.delete('/users/:id', async (req, res) => {
    const { password } = req.body;

    try {
        const user = await User.findByPk(req.params.id);
        if (!user) {
            return res.status(404).json({ error: 'Usuário não encontrado' });
        }

        if (!password || String(password).trim() !== user.password) {
            return res.status(401).json({ error: 'Senha incorreta para excluir a conta' });
        }

        await Note.destroy({ where: { userId: user.id } });
        await CommunityPost.destroy({ where: { userId: user.id } });
        await Comment.destroy({ where: { userId: user.id } });
        await user.destroy();

        res.status(200).send('Conta excluída com sucesso');
    } catch (err) {
        res.status(500).json({ error: 'Erro ao excluir conta' });
    }
});

// Buscar apenas as anotações do usuário logado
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

// Criar nova anotação vinculada ao usuário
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

// Excluir anotação do usuário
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
// 3. ROTAS DE COMENTÁRIOS (NOTÍCIAS, BLOG E COMUNIDADE)
// ==========================================

// Buscar todos os comentários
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
        const userExists = await User.findByPk(userId);
        if (!userExists) {
            return res.status(401).json({ error: 'Usuário inválido ou não autenticado' });
        }

        const fallbackAvatar = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(userExists.username)}`;
        const newComment = await Comment.create({
            content: String(content).trim(),
            date: new Date().toISOString(),
            userId,
            username: userExists.username,
            userAvatar: userExists.avatarUrl || fallbackAvatar,
            targetType,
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
// 4. ROTAS DA COMUNIDADE (ESTILO REDDIT)
// ==========================================

// Listar todos os posts da comunidade
api.get('/community', async (req, res) => {
    try {
        const posts = await CommunityPost.findAll({ order: [['id', 'DESC']] });
        res.json(posts);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar posts da comunidade' });
    }
});

// Criar post na comunidade (Apenas usuários logados)
api.post('/community', async (req, res) => {
    const { title, content, topic, imageUrl, userId, username } = req.body;

    if (!userId || !username || !title) {
        return res.status(400).json({ error: 'Título e usuário logado são obrigatórios' });
    }

    try {
        const userExists = await User.findByPk(userId);
        if (!userExists) {
            return res.status(401).json({ error: 'Usuário inválido' });
        }

        const cleanImageUrl = extractDirectImageUrl(imageUrl);
        const fallbackAvatar = `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${encodeURIComponent(userExists.username)}`;
        const newPost = await CommunityPost.create({
            title: String(title).trim(),
            content: content ? String(content).trim() : '',
            topic: topic || 'Geral',
            imageUrl: cleanImageUrl,
            date: new Date().toISOString(),
            userId,
            username: userExists.username,
            userAvatar: userExists.avatarUrl || fallbackAvatar
        });

        res.status(201).json(newPost);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao criar publicação' });
    }
});

// Deletar post da comunidade (Autor do post ou Admin)
api.delete('/community/:id', async (req, res) => {
    const { userId, adminPassword } = req.body;

    try {
        const post = await CommunityPost.findByPk(req.params.id);
        if (!post) {
            return res.status(404).json({ error: 'Publicação não encontrada' });
        }

        const isOwner = userId && Number(post.userId) === Number(userId);
        const isAdmin = adminPassword && String(adminPassword).trim() === "admin123";

        if (!isOwner && !isAdmin) {
            return res.status(403).json({ error: 'Sem permissão para excluir esta publicação' });
        }

        await post.destroy();
        await Comment.destroy({ where: { targetType: 'community', targetId: req.params.id } });
        res.status(200).send('Publicação excluída');
    } catch (err) {
        res.status(500).json({ error: 'Erro ao excluir publicação' });
    }
});

// ==========================================
// 5. ROTAS DAS NOTÍCIAS E BLOG (ADMIN)
// ==========================================

// Login Geral do Admin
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

// Inicialização do Servidor
api.listen(3000, () => {
    console.log('🚀 Servidor rodando na porta 3000');
});