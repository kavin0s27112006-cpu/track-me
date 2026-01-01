/**
 * Tracker Premium - Core Application Logic
 * Powered by Google Firebase Firestore (Compat Mode for Zero-Setup)
 */

// Initialize via Global Namespace (Compat SDK)
const firebaseConfig = {
    apiKey: "AIzaSyBnuxSz0blRFTWPLSj2Fsxlu5sP6jLobXU",
    authDomain: "track-kavins.firebaseapp.com",
    projectId: "track-kavins",
    storageBucket: "track-kavins.firebasestorage.app",
    messagingSenderId: "48833349296",
    appId: "1:48833349296:web:344dfc7d3d6396bdc01d75",
    measurementId: "G-4C78D2WBV4"
};

// Initialize
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// Enable Offline Persistence
db.enablePersistence().catch((err) => {
    if (err.code == 'failed-precondition') {
        console.log('Persistence failed: Multiple tabs open');
    } else if (err.code == 'unimplemented') {
        console.log('Persistence not supported');
    }
});

const auth = firebase.auth();

// --- Data Service (Firestore Wrapper) ---
class DataService {
    constructor(uid) {
        this.uid = uid;
        this.COLLECTIONS = {
            TASKS: 'tasks',
            REMINDERS: 'reminders',
            HABITS: 'habits'
        };
    }

    // Helper to get user-specific collection reference
    getUserCollection(collectionName) {
        return db.collection('users').doc(this.uid).collection(collectionName);
    }

    async getAll(collectionName) {
        try {
            const snapshot = await this.getUserCollection(collectionName).get();
            return snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
        } catch (error) {
            console.error("Error getting docs: ", error);
            return [];
        }
    }

    async add(collectionName, item) {
        try {
            const docRef = await this.getUserCollection(collectionName).add(item);
            return {
                ...item,
                id: docRef.id
            };
        } catch (error) {
            console.error("Error adding doc: ", error);
            throw error;
        }
    }

    async update(collectionName, id, updates) {
        try {
            await this.getUserCollection(collectionName).doc(id).update(updates);
        } catch (error) {
            console.error("Error updating doc: ", error);
        }
    }

    async delete(collectionName, id) {
        try {
            await this.getUserCollection(collectionName).doc(id).delete();
        } catch (error) {
            console.error("Error deleting doc: ", error);
        }
    }
}

// --- Application Controller ---
class TrackerApp {
    constructor() {
        this.api = null; // Will init after login
        this.user = null;
        this.confirmationResult = null; // For phone auth
        this.state = {
            tasks: [],
            reminders: [],
            habits: [],
            taskFilter: 'today',
            loading: true
        };
        this.listenToAuth();
    }

    listenToAuth() {
        auth.onAuthStateChanged(user => {
            if (user) {
                this.user = user;
                this.api = new DataService(user.uid);
                this.showView('dashboard');
                this.initData();
            } else {
                this.user = null;
                this.api = null;
                this.showView('auth-view');
            }
        });
    }

    initData() {
        this.renderTasks();
        this.refreshData();
        this.checkRemindersLoop();
    }

    async refreshData() {
        if (!this.api) return;
        this.state.loading = true;

        try {
            const [tasks, reminders, habits] = await Promise.all([
                this.api.getAll(this.api.COLLECTIONS.TASKS),
                this.api.getAll(this.api.COLLECTIONS.REMINDERS),
                this.api.getAll(this.api.COLLECTIONS.HABITS)
            ]);

            this.state.tasks = tasks;
            this.state.reminders = reminders;
            this.state.habits = habits;
        } catch (e) {
            console.error("Load error", e);
        } finally {
            this.state.loading = false;
        }

        const activeView = document.querySelector('.view.active');
        if (activeView && activeView.id !== 'auth-view') {
            if (activeView.id === 'tasks' || activeView.id === 'dashboard') this.renderTasks(); // Rendering tasks on dashboard too? No, usually not list but just in case.
            // Actually dashboard has no direct list in original code, but navigating to tasks does.
            // Let's just re-render current view logic
            if (activeView.id === 'tasks') this.renderTasks();
            if (activeView.id === 'reminders') this.renderReminders();
            if (activeView.id === 'routine') this.renderRoutine();
        }
    }

    // --- Auth Methods ---
    // --- Auth Methods ---
    toggleAuthMode(mode) {
        const loginForm = document.getElementById('login-form');
        const signupForm = document.getElementById('signup-form');
        const btns = document.querySelectorAll('.auth-tab');

        if (mode === 'login') {
            loginForm.style.display = 'block';
            signupForm.style.display = 'none';
            btns[0].classList.add('active');
            btns[1].classList.remove('active');
        } else {
            loginForm.style.display = 'none';
            signupForm.style.display = 'block';
            btns[0].classList.remove('active');
            btns[1].classList.add('active');
        }
        document.getElementById('auth-error').textContent = '';
    }

    async login() {
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;
        const errorDiv = document.getElementById('auth-error');
        errorDiv.textContent = '';

        if (!email || !password) {
            errorDiv.textContent = 'Please enter email and password.';
            return;
        }

        try {
            await auth.signInWithEmailAndPassword(email, password);
        } catch (error) {
            console.error("Login Error:", error);
            errorDiv.textContent = this.getAuthErrorMessage(error);
        }
    }

    async signup() {
        const email = document.getElementById('signup-email').value;
        const password = document.getElementById('signup-password').value;
        const confirm = document.getElementById('signup-confirm').value;
        const errorDiv = document.getElementById('auth-error');
        errorDiv.textContent = '';

        if (!email || !password) {
            errorDiv.textContent = 'Please fill in all fields.';
            return;
        }

        if (password !== confirm) {
            errorDiv.textContent = "Passwords do not match.";
            return;
        }

        if (password.length < 6) {
            errorDiv.textContent = "Password should be at least 6 characters.";
            return;
        }

        try {
            await auth.createUserWithEmailAndPassword(email, password);
            // Auto-login happens via listener
        } catch (error) {
            console.error("Signup Error:", error);
            errorDiv.textContent = this.getAuthErrorMessage(error);
        }
    }

    getAuthErrorMessage(error) {
        switch (error.code) {
            case 'auth/user-not-found': return 'Account not found. Please sign up.';
            case 'auth/wrong-password': return 'Incorrect password.';
            case 'auth/invalid-email': return 'Invalid email address.';
            case 'auth/email-already-in-use': return 'Email is already registered.';
            case 'auth/weak-password': return 'Password should be stronger.';
            case 'auth/network-request-failed': return 'Network error. Check connection.';
            default: return 'Authentication failed. Please try again.';
        }
    }

    togglePhoneAuth() {
        const emailContainer = document.getElementById('email-auth-container');
        const phoneContainer = document.getElementById('phone-auth-container');

        if (emailContainer.style.display === 'none') {
            emailContainer.style.display = 'block';
            phoneContainer.style.display = 'none';
        } else {
            emailContainer.style.display = 'none';
            phoneContainer.style.display = 'block';
            if (!window.recaptchaVerifier) {
                window.recaptchaVerifier = new firebase.auth.RecaptchaVerifier('recaptcha-container', {
                    'size': 'normal'
                });
                window.recaptchaVerifier.render(); // Explicit render to ensure it appears
            }
        }
    }

    async sendOTP() {
        const phone = document.getElementById('auth-phone').value;
        if (!phone) return alert("Enter phone number");

        const btn = document.getElementById('send-otp-btn');
        btn.textContent = "Sending...";

        try {
            this.confirmationResult = await auth.signInWithPhoneNumber(phone, window.recaptchaVerifier);
            document.getElementById('otp-input-container').style.display = 'block';
            btn.style.display = 'none';
        } catch (error) {
            console.error(error);
            alert("Error sending OTP: " + error.message);
            btn.textContent = "Send OTP";
            // Reset captcha if needed
            window.recaptchaVerifier.render().then(widgetId => {
                grecaptcha.reset(widgetId);
            });
        }
    }

    async verifyOTP() {
        const code = document.getElementById('auth-otp').value;
        if (!code) return;
        try {
            await this.confirmationResult.confirm(code);
        } catch (error) {
            alert("Invalid Code");
        }
    }

    logout() {
        auth.signOut();
        // UI reset happens in listener
    }

    showView(viewId) {
        document.querySelectorAll('.view').forEach(v => {
            v.classList.remove('active');
            v.classList.add('hidden'); // Ensure hidden class is applied
            v.style.display = 'none';
        });

        const next = document.getElementById(viewId);
        next.classList.remove('hidden');
        next.style.display = 'block';
        requestAnimationFrame(() => {
            next.classList.add('active');
        });

        // Navigation helper for "back" buttons in sub-views
        if (viewId === 'tasks') this.renderTasks();
        if (viewId === 'reminders') this.renderReminders();
        if (viewId === 'routine') this.renderRoutine();
    }

    // Wrapper for original navigateTo to just use showView
    navigateTo(viewId) {
        this.showView(viewId);
    }

    // --- Tasks ---
    async addTask() {
        const input = document.getElementById('task-input');
        const dateInput = document.getElementById('task-date');

        if (!input.value || !dateInput.value) return alert('Please enter task and deadline.');

        const newTask = {
            title: input.value,
            date: dateInput.value,
            completed: false,
            createdAt: new Date().toISOString()
        };

        // Optimistic
        const activeBtn = document.querySelector('#tasks .action-btn');
        activeBtn.textContent = 'Adding...';
        const tempId = 'temp-' + Date.now();
        this.state.tasks.push({ ...newTask, id: tempId });
        this.renderTasks();
        input.value = '';

        const addedItem = await this.api.add(this.api.COLLECTIONS.TASKS, newTask);
        this.state.tasks = this.state.tasks.map(t => t.id === tempId ? addedItem : t);

        activeBtn.textContent = 'Add Task';
        this.renderTasks();
    }

    async toggleTask(id) {
        const task = this.state.tasks.find(t => t.id === id);
        if (task) {
            task.completed = !task.completed;
            this.renderTasks();
            await this.api.update(this.api.COLLECTIONS.TASKS, id, { completed: task.completed });
        }
    }

    async deleteTask(id) {
        const originalState = [...this.state.tasks];
        this.state.tasks = this.state.tasks.filter(t => t.id !== id);
        this.renderTasks();

        try {
            await this.api.delete(this.api.COLLECTIONS.TASKS, id);
        } catch (e) {
            this.state.tasks = originalState;
            this.renderTasks();
        }
    }

    setTaskFilter(filter, btnElement) {
        this.state.taskFilter = filter;
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btnElement.classList.add('active');
        this.renderTasks();
    }

    renderTasks() {
        const container = document.getElementById('task-list');
        if (!container) return; // Guard for when on dashboard
        container.innerHTML = '';

        if (this.state.loading) {
            container.innerHTML = `
                <div class="skeleton skeleton-card"></div>
                <div class="skeleton skeleton-card"></div>
                <div class="skeleton skeleton-card"></div>
            `;
            return;
        }

        const now = new Date();
        const todayStr = now.toISOString().split('T')[0];

        const filtered = this.state.tasks.filter(t => {
            const tDate = new Date(t.date);
            const tDateStr = t.date.split('T')[0];
            const isOverdue = tDate < now && !t.completed;

            if (this.state.taskFilter === 'completed') return t.completed;
            if (t.completed) return false;
            if (this.state.taskFilter === 'today') return tDateStr === todayStr && !isOverdue;
            if (this.state.taskFilter === 'upcoming') return tDate > now && tDateStr !== todayStr;
            if (this.state.taskFilter === 'missing') return isOverdue;
            return true;
        }).sort((a, b) => new Date(a.date) - new Date(b.date));

        if (filtered.length === 0) {
            container.innerHTML = '<div style="text-align:center; color: var(--text-secondary); margin-top: 20px;">No tasks found.</div>';
            return;
        }

        filtered.forEach(task => {
            const isOverdue = new Date(task.date) < now && !task.completed;
            const el = document.createElement('div');
            el.className = `item-card ${isOverdue ? 'missing' : ''}`;
            el.innerHTML = `
                <div class="item-checkbox ${task.completed ? 'checked' : ''}" onclick="window.app.toggleTask('${task.id}')"></div>
                <div class="item-content ${task.completed ? 'completed' : ''}">
                    <h4>${task.title}</h4>
                    <div class="item-meta">
                        <span>📅 ${new Date(task.date).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                        ${isOverdue ? '<span style="color:var(--danger)">(Overdue)</span>' : ''}
                    </div>
                </div>
                <button class="delete-btn" onclick="window.app.deleteTask('${task.id}')">✕</button>
            `;
            container.appendChild(el);
        });
    }

    // --- Reminders ---
    requestNotificationPermission() {
        Notification.requestPermission().then(permission => {
            if (permission === "granted") alert("Notifications enabled.");
        });
    }

    async addReminder() {
        const input = document.getElementById('reminder-input');
        const dateInput = document.getElementById('reminder-date');
        if (!input.value || !dateInput.value) return alert('Please enter data.');

        const newReminder = {
            text: input.value,
            date: dateInput.value,
            notified: false
        };

        const activeBtn = document.querySelector('#reminders .action-btn');
        activeBtn.textContent = 'Saving...';

        const tempId = 'temp-' + Date.now();
        this.state.reminders.push({ ...newReminder, id: tempId });
        this.renderReminders();
        input.value = '';

        const added = await this.api.add(this.api.COLLECTIONS.REMINDERS, newReminder);
        this.state.reminders = this.state.reminders.map(r => r.id === tempId ? added : r);

        activeBtn.textContent = 'Set Reminder';
        this.renderReminders();
    }

    renderReminders() {
        const container = document.getElementById('reminder-list');
        if (!container) return;
        container.innerHTML = '';

        if (this.state.loading) {
            container.innerHTML = `
                <div class="skeleton skeleton-card"></div>
                <div class="skeleton skeleton-card"></div>
            `;
            return;
        }

        this.state.reminders.sort((a, b) => new Date(a.date) - new Date(b.date)).forEach(r => {
            const el = document.createElement('div');
            el.className = 'item-card';
            el.innerHTML = `
                <div class="item-content">
                    <h4>${r.text}</h4>
                    <div class="item-meta">⏰ ${new Date(r.date).toLocaleString()}</div>
                </div>
                <button class="delete-btn" onclick="window.app.deleteReminder('${r.id}')">✕</button>
            `;
            container.appendChild(el);
        });
    }

    async deleteReminder(id) {
        this.state.reminders = this.state.reminders.filter(r => r.id !== id);
        this.renderReminders();
        await this.api.delete(this.api.COLLECTIONS.REMINDERS, id);
    }

    checkRemindersLoop() {
        if (this.reminderInterval) clearInterval(this.reminderInterval);
        this.reminderInterval = setInterval(() => {
            const now = new Date();
            this.state.reminders.forEach(async r => {
                if (!r.notified && new Date(r.date) <= now) {
                    new Notification("Tracker", { body: r.text });
                    r.notified = true;
                    // Optimistic update local
                    await this.api.update(this.api.COLLECTIONS.REMINDERS, r.id, { notified: true });
                }
            });
        }, 10000);
    }

    // --- Habits ---
    async addHabit() {
        const input = document.getElementById('habit-input');
        if (!input.value) return;

        const newHabit = { title: input.value, history: {} };
        const activeBtn = document.querySelector('#routine .action-btn');
        activeBtn.textContent = 'Saving...';

        const tempId = 'temp-' + Date.now();
        this.state.habits.push({ ...newHabit, id: tempId });
        this.renderRoutine();
        input.value = '';

        const added = await this.api.add(this.api.COLLECTIONS.HABITS, newHabit);
        this.state.habits = this.state.habits.map(h => h.id === tempId ? added : h);

        activeBtn.textContent = 'Start Tracking';
        this.renderRoutine();
    }

    async toggleHabit(id) {
        const habit = this.state.habits.find(h => h.id === id);
        if (!habit) return;
        const today = new Date().toISOString().split('T')[0];
        if (habit.history[today]) delete habit.history[today];
        else habit.history[today] = true;

        this.renderRoutine();
        await this.api.update(this.api.COLLECTIONS.HABITS, id, { history: habit.history });
    }

    renderRoutine() {
        const container = document.getElementById('habit-list');
        if (!container) return;
        container.innerHTML = '';
        const today = new Date().toISOString().split('T')[0];

        this.state.habits.forEach(h => {
            const streak = this.calculateStreak(h);
            const isDone = !!h.history[today];
            const el = document.createElement('div');
            el.className = 'item-card';
            el.style.borderLeftColor = isDone ? 'var(--success)' : 'transparent';
            el.innerHTML = `
                <div class="item-content">
                    <h4>${h.title}</h4>
                    <div class="item-meta">Current Streak: <b style="color:var(--accent)">${streak} days</b> 🔥</div>
                </div>
                <button class="action-btn" style="padding: 8px 16px; font-size: 0.8rem; background: ${isDone ? 'var(--card-hover)' : 'var(--accent)'}; color: ${isDone ? '#fff' : '#000'}" onclick="window.app.toggleHabit('${h.id}')">
                    ${isDone ? 'Undo' : 'Check In'}
                </button>
             `;
            container.appendChild(el);
        });
        this.renderHeatmap();
    }

    calculateStreak(habit) {
        let streak = 0;
        const today = new Date();
        for (let i = 0; i < 365; i++) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const key = d.toISOString().split('T')[0];
            if (habit.history[key]) streak++;
            else if (i === 0) continue;
            else break;
        }
        return streak;
    }

    renderHeatmap() {
        const grid = document.getElementById('heatmap-grid');
        if (!grid) return;
        grid.innerHTML = '';
        const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

        for (let w = 4; w >= 0; w--) {
            const col = document.createElement('div');
            col.className = 'heatmap-column';
            for (let d = 0; d < 7; d++) {
                const dayOffset = (w * 7) + (6 - d);
                const date = new Date();
                date.setDate(date.getDate() - dayOffset);
                const dateStr = date.toISOString().split('T')[0];

                const cell = document.createElement('div');
                cell.className = 'heatmap-cell';

                const totalHabits = this.state.habits.length;
                let completedCount = 0;
                let completedList = [];

                if (totalHabits > 0) {
                    this.state.habits.forEach(h => {
                        if (h.history[dateStr]) {
                            completedCount++;
                            completedList.push(h.title);
                        }
                    });
                }

                const intensity = totalHabits > 0 ? (completedCount / totalHabits) : 0;

                if (intensity > 0) {
                    cell.style.background = `var(--accent)`;
                    cell.style.opacity = 0.2 + (intensity * 0.8);
                }

                // Enhanced Tooltip
                const dayName = days[date.getDay()];
                const monthName = months[date.getMonth()];
                const formattedDate = `${dayName}, ${monthName} ${date.getDate()}`;

                let tooltip = `${formattedDate}\nScore: ${Math.round(intensity * 100)}% (${completedCount}/${totalHabits})`;
                if (completedList.length > 0) {
                    tooltip += `\n• ${completedList.join('\n• ')}`;
                }

                cell.title = tooltip;
                col.appendChild(cell);
            }
            grid.appendChild(col);
        }
    }
}

// Global Init for Compat Mode
window.app = new TrackerApp();
