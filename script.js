// State management
const state = {
    mood: null,
    hours: null,
    planType: null,
    tasks: [],
    schedule: [],
    screenHistory: ['homeScreen'],

    // Timer state
    timerMode: null, // 'pomodoro' or 'simple'
    timerRunning: false,
    timerInterval: null,
    timeElapsed: 0, // in seconds
    currentSession: 'work', // 'work' or 'break'
    sessionDuration: 1500, // 25 min default for pomodoro
    pomodoroWork: 1500, // 25 min
    pomodoroBreak: 300,  // 5 min
    originalSessionDuration: 1500,
    currentTaskName: '',

    // Metrics
    metrics: {
        workflowStartTime: null,
        workflowType: null,          // 'generated' or 'own'
        moodSelected: null,
        moodSelectionTime: null,

        // Task entry
        tasksAddedCount: 0,
        taskEntryStartTime: null,
        taskEntryEndTime: null,

        // Timer
        timerCreatedTime: null,
        timerModeSelected: null,
        sessionStartTime: null,
        sessionEndTime: null,
        pauseResumeCount: 0,
        taskSelectionTime: null,

        // Survey (attitudinal)
        focusLevel: null,           
        taskDifficulty: null,       
        wouldUseAgain: null,        
        moodAfter: null,            
        workflowClarity: null       
    },
    allTrials: []
};

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    // Load any saved data
    loadState();
    initializeMetrics();  // Initialize metrics at app start

    // Attach interaction tweaks
    attachInteractionTweaks();

    // Ensure start date/time inputs are set (default: tomorrow 09:00)
    const startInput = document.getElementById('startDate');
    const startTimeInput = document.getElementById('startTime');

    if (startInput) {
        if (state.startDate) {
            const sd = new Date(state.startDate);
            startInput.value = sd.toISOString().slice(0,10);
            if (startTimeInput) startTimeInput.value = sd.toTimeString().slice(0,5);
        } else {
            const t = new Date();
            t.setDate(t.getDate() + 1);
            startInput.value = t.toISOString().slice(0,10);
            if (startTimeInput) startTimeInput.value = '09:00';
            state.startDate = new Date(
                t.getFullYear(),
                t.getMonth(),
                t.getDate(),
                9, 0, 0, 0
            );
        }

        // IMPORTANT: keep state.startDate in sync when user changes inputs
        startInput.addEventListener('change', saveState);
    }
    if (startTimeInput) {
        startTimeInput.addEventListener('change', saveState);
    }

    goToScreen('homeScreen');
    precomputeSchedulePreview();
    initMoodSlider();
});

// Initialize mood slider behavior (B-version)
function initMoodSlider() {
    const slider = document.getElementById('moodSlider');
    const label = document.getElementById('moodSelectedText');
    if (!slider || !label) return;

    const moodMap = {
        1: 'frustrated',
        2: 'overstimulated',
        3: 'tired',
        4: 'content',
        5: 'happy'
    };

    const moodLabelText = {
        1: 'Frustrated',
        2: 'Overstimulated',
        3: 'Tired',
        4: 'Content',
        5: 'Happy'
    };

    // If state has saved mood, set slider accordingly
    if (state.mood) {
        const inv = Object.keys(moodMap).find(k => moodMap[k] === state.mood);
        if (inv) slider.value = inv;
        label.textContent = moodLabelText[slider.value] || '';
    } else {
        label.textContent = moodLabelText[slider.value] || '';
    }

    // Live update while sliding
    slider.addEventListener('input', (e) => {
        const v = parseInt(e.target.value, 10);
        label.textContent = moodLabelText[v] || '';
    });

    // On change (final selection), record mood and move forward
    slider.addEventListener('change', (e) => {
        const v = parseInt(e.target.value, 10);
        const mood = moodMap[v];
        state.mood = mood;
        recordMoodSelection(mood);
        saveState();

        setTimeout(() => goToScreen('hoursScreen'), 180);
    });
}

// Interaction tweaks & keyboard shortcuts
function attachInteractionTweaks() {
    const selectors = [
        '.next-btn', '.timer-btn', '.save-btn', '.add-task-btn',
        '.rating-btn', '.mood-btn', '.plan-btn', '.hours-btn',
        '.delete-task-btn', '.yes-no-btn', '.edit-btn', '.csv-btn'
    ];
    selectors.forEach(sel => {
        document.querySelectorAll(sel).forEach(btn => {
            btn.addEventListener('pointerdown', () => btn.classList.add('pressed'));
            btn.addEventListener('pointerup', () => btn.classList.remove('pressed'));
            btn.addEventListener('pointercancel', () => btn.classList.remove('pressed'));
            btn.addEventListener('mouseleave', () => btn.classList.remove('pressed'));
        });
    });

    // Keyboard shortcuts for timer screen
    document.addEventListener('keydown', (e) => {
        const activeEl = document.activeElement;
        const tag = activeEl && activeEl.tagName ? activeEl.tagName.toLowerCase() : '';
        const isEditable = tag === 'input' || tag === 'textarea' || tag === 'select' || (activeEl && activeEl.isContentEditable);
        if (isEditable) return;

        const active = document.querySelector('.screen.active');
        if (!active) return;
        const id = active.id;

        if (id === 'timerScreen') {
            if (e.code === 'Space') {
                e.preventDefault();
                toggleTimer();
            }
            if (e.key === 'r' || e.key === 'R') {
                resetTimer();
            }
            if (e.key === 'n' || e.key === 'N') {
                endTimer();
            }
        }

        // Global quick start: 's'
        if (e.key === 's' || e.key === 'S') {
            startTimer();
        }
    });

    // Live schedule preview (currently based on tasks)
    const taskName = document.getElementById('taskName');
    if (taskName) {
        taskName.addEventListener('input', debounce(precomputeSchedulePreview, 220));
    }
}

// Debounce helper
function debounce(fn, wait) {
    let t;
    return function(...args) {
        clearTimeout(t);
        t = setTimeout(() => fn.apply(this, args), wait);
    };
}

// Very lightweight preview of total task time
function precomputeSchedulePreview() {
    const previewEl = document.getElementById('schedulePreview');
    if (!previewEl) return;
    const totalMinutes = state.tasks.reduce((s, t) => s + Math.round((t.duration || 0) * 60), 0);
    const totalHours = (totalMinutes / 60).toFixed(1);
    if (state.tasks.length === 0) {
        previewEl.textContent = 'No tasks yet — add a task and I can estimate total study time instantly.';
    } else {
        previewEl.textContent = `Estimated total tasks: ${state.tasks.length} • ${totalHours} hrs (preview)`;
    }
}

// Screen Navigation
function goToScreen(screenId) {
    const currentScreen = document.querySelector('.screen.active');
    if (currentScreen) currentScreen.classList.remove('active');
    
    const newScreen = document.getElementById(screenId);
    if (newScreen) {
        newScreen.classList.add('active');
        state.screenHistory.push(screenId);
    }
}

function goBack() {
    if (state.screenHistory.length > 1) {
        state.screenHistory.pop();
        const previousScreenId = state.screenHistory[state.screenHistory.length - 1];
        
        const currentScreen = document.querySelector('.screen.active');
        if (currentScreen) currentScreen.classList.remove('active');
        
        const previousScreen = document.getElementById(previousScreenId);
        if (previousScreen) previousScreen.classList.add('active');
    }
}

// === METRICS FUNCTIONS ===
function initializeMetrics() {
    state.metrics = {
        workflowStartTime: new Date(),
        workflowType: null,
        moodSelected: null,
        moodSelectionTime: null,
        tasksAddedCount: 0,
        taskEntryStartTime: null,
        taskEntryEndTime: null,
        timerCreatedTime: null,
        timerModeSelected: null,
        sessionStartTime: null,
        sessionEndTime: null,
        pauseResumeCount: 0,
        taskSelectionTime: null,
        focusLevel: null,
        taskDifficulty: null,
        wouldUseAgain: null,
        moodAfter: null,
        workflowClarity: null
    };
    loadTrials();
}

function recordMoodSelection(mood) {
    state.metrics.moodSelected = mood;
    state.metrics.moodSelectionTime = new Date();
}

function recordWorkflowType(type) {
    state.metrics.workflowType = type;
    state.metrics.taskEntryStartTime = new Date();
}

function recordTasksAdded() {
    state.metrics.tasksAddedCount = state.tasks.length;
    state.metrics.taskEntryEndTime = new Date();
}

function recordTimerStart() {
    if (!state.metrics.timerCreatedTime) {
        state.metrics.timerCreatedTime = new Date();
    }
}

function recordTimerModeSelection(mode) {
    state.metrics.timerModeSelected = mode;
}

function recordSessionStart() {
    if (!state.metrics.sessionStartTime) {
        state.metrics.sessionStartTime = new Date();
    }
    if (!state.metrics.taskSelectionTime) {
        state.metrics.taskSelectionTime = state.metrics.sessionStartTime;
    }
}

function recordSessionEnd() {
    state.metrics.sessionEndTime = new Date();
}

function recordPauseResume() {
    state.metrics.pauseResumeCount++;
}

function aggregateSessionMetrics() {
    const m = state.metrics;

    const totalWorkflowTime = m.workflowStartTime && m.sessionEndTime
        ? Math.round((m.sessionEndTime - m.workflowStartTime) / 1000)
        : null;

    const taskEntryDuration = m.taskEntryStartTime && m.taskEntryEndTime
        ? Math.round((m.taskEntryEndTime - m.taskEntryStartTime) / 1000)
        : null;

    const timeToFirstStart = m.sessionStartTime && m.timerCreatedTime
        ? Math.round((m.sessionStartTime - m.timerCreatedTime) / 1000)
        : null;

    const totalSessionTime = m.sessionEndTime && m.sessionStartTime
        ? Math.round((m.sessionEndTime - m.sessionStartTime) / 1000)
        : null;

    const moodMap = {
        happy: 5,
        content: 4,
        tired: 3,
        overstimulated: 2,
        frustrated: 1
    };

    const moodSelectedNumeric = (typeof m.moodSelected === 'number')
        ? m.moodSelected
        : (m.moodSelected && moodMap[m.moodSelected] !== undefined)
            ? moodMap[m.moodSelected]
            : null;

    const moodAfterNumeric = (typeof m.moodAfter === 'number')
        ? m.moodAfter
        : (m.moodAfter ? Number(m.moodAfter) : null);

    const moodShift = (moodAfterNumeric !== null && moodSelectedNumeric !== null)
        ? moodAfterNumeric - moodSelectedNumeric
        : null;

    return {
        timestamp: new Date().toISOString(),
        workflowType: m.workflowType,
        totalWorkflowTime,
        moodSelected: moodSelectedNumeric !== null ? moodSelectedNumeric : m.moodSelected,
        moodAfter: moodAfterNumeric !== null ? moodAfterNumeric : m.moodAfter,
        moodShift,
        tasksAdded: m.tasksAddedCount,
        taskEntryDuration,
        timerMode: m.timerModeSelected,
        timeToFirstStart,
        totalSessionTime,
        pauseResumeCount: m.pauseResumeCount,
        focusLevel: m.focusLevel,
        taskDifficulty: m.taskDifficulty,
        wouldUseAgain: m.wouldUseAgain,
        workflowClarity: m.workflowClarity
    };
}

function saveTrialData() {
    const trial = aggregateSessionMetrics();
    state.allTrials.push(trial);
    localStorage.setItem('timerTrials', JSON.stringify(state.allTrials));
}

function loadTrials() {
    const saved = localStorage.getItem('timerTrials');
    state.allTrials = saved ? JSON.parse(saved) : [];
}

function clearAllTrials() {
    state.allTrials = [];
    localStorage.removeItem('timerTrials');
}

function exportTrialsAsCSV() {
    if (state.allTrials.length === 0) {
        return 'No trial data available';
    }

    const headers = [
        'Timestamp',
        'Workflow Type',
        'Total Workflow Time (s)',
        'Mood Selected (1-5)',
        'Mood After (1-5)',
        'Mood Shift',
        'Tasks Added',
        'Task Entry Duration (s)',
        'Timer Mode',
        'Time to First Start (s)',
        'Total Session Time (s)',
        'Pause/Resume Count',
        'Focus Level (1-5)',
        'Task Difficulty (1-5)',
        'Would Use Again',
        'Workflow Clarity (1-5)'
    ];

    const rows = state.allTrials.map(trial => [
        trial.timestamp,
        trial.workflowType,
        trial.totalWorkflowTime,
        trial.moodSelected,
        trial.moodAfter,
        trial.moodShift,
        trial.tasksAdded,
        trial.taskEntryDuration,
        trial.timerMode,
        trial.timeToFirstStart,
        trial.totalSessionTime,
        trial.pauseResumeCount,
        trial.focusLevel,
        trial.taskDifficulty,
        trial.wouldUseAgain,
        trial.workflowClarity
    ]);
    const csv = [
        headers.join(','),
        ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    return csv;
}

// === SURVEY HANDLERS ===
function setRating(field, value) {
    state.metrics[field] = value;
    
    if (field === 'wouldUseAgain') {
        document.querySelectorAll('.yes-no-btn').forEach(btn => {
            btn.classList.remove('selected');
        });
        event.target.classList.add('selected');
    } else {
        const question = event.target.closest('.survey-question');
        if (question) {
            question.querySelectorAll('.rating-btn').forEach(btn => {
                btn.classList.remove('selected');
            });
            event.target.classList.add('selected');
        }
    }
}

function submitSurvey() {
    if (!state.metrics.focusLevel) {
        alert('Please rate your focus level');
        return;
    }
    if (!state.metrics.taskDifficulty) {
        alert('Please rate task difficulty');
        return;
    }
    if (!state.metrics.workflowClarity) {
        alert('Please rate workflow clarity');
        return;
    }
    if (!state.metrics.moodAfter) {
        alert('Please rate your mood');
        return;
    }
    if (!state.metrics.wouldUseAgain) {
        alert('Please indicate if you would use this workflow again');
        return;
    }

    saveTrialData();
    displayResults();
}

function displayResults() {
    goToScreen('resultsScreen');
    
    let avgFocusLevel = 0;
    let avgTaskDifficulty = 0;
    let avgWorkflowClarity = 0;
    let avgMoodShift = 0;
    let wouldUseAgainCount = 0;
    const totalSessions = state.allTrials.length;

    state.allTrials.forEach(trial => {
        if (trial.focusLevel) avgFocusLevel += trial.focusLevel;
        if (trial.taskDifficulty) avgTaskDifficulty += trial.taskDifficulty;
        if (trial.workflowClarity) avgWorkflowClarity += trial.workflowClarity;
        if (trial.moodShift) avgMoodShift += trial.moodShift;
        if (trial.wouldUseAgain === 'Yes') wouldUseAgainCount++;
    });

    if (totalSessions > 0) {
        avgFocusLevel = (avgFocusLevel / totalSessions).toFixed(1);
        avgTaskDifficulty = (avgTaskDifficulty / totalSessions).toFixed(1);
        avgWorkflowClarity = (avgWorkflowClarity / totalSessions).toFixed(1);
        avgMoodShift = (avgMoodShift / totalSessions).toFixed(2);
    }

    const wouldUseAgainPercent = totalSessions > 0 
        ? Math.round((wouldUseAgainCount / totalSessions) * 100)
        : 0;

    const generatedTrials = state.allTrials.filter(t => t.workflowType === 'generated');
    const ownTrials = state.allTrials.filter(t => t.workflowType === 'own');

    const resultsHTML = `
        <div class="stat-card full">
            <h4>Total Sessions</h4>
            <span class="stat-value">${totalSessions}</span>
        </div>
        
        <div class="stat-card">
            <h4>Generated Schedule</h4>
            <span class="stat-value">${generatedTrials.length}</span>
        </div>
        
        <div class="stat-card">
            <h4>Own Schedule</h4>
            <span class="stat-value">${ownTrials.length}</span>
        </div>
        
        <div class="stat-card">
            <h4>Avg Focus Level</h4>
            <span class="stat-value">${avgFocusLevel}/5</span>
        </div>
        
        <div class="stat-card">
            <h4>Avg Task Difficulty</h4>
            <span class="stat-value">${avgTaskDifficulty}/5</span>
        </div>
        
        <div class="stat-card">
            <h4>Avg Workflow Clarity</h4>
            <span class="stat-value">${avgWorkflowClarity}/5</span>
        </div>
        
        <div class="stat-card">
            <h4>Avg Mood Shift</h4>
            <span class="stat-value">${avgMoodShift}</span>
        </div>
        
        <div class="stat-card full">
            <h4>Would Use Again</h4>
            <span class="stat-value">${wouldUseAgainPercent}%</span>
        </div>
    `;

    document.getElementById('resultsContainer').innerHTML = resultsHTML;
}

function downloadCSV() {
    const csv = exportTrialsAsCSV();
    if (csv === 'No trial data available') {
        alert('No trial data to export');
        return;
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', `mood-study-trials-${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// Mood Selection (legacy, not used by slider but kept)
function selectMood(mood) {
    state.mood = mood;
    recordMoodSelection(mood);
    
    document.querySelectorAll('.mood-btn').forEach(btn => {
        btn.classList.remove('selected');
        btn.setAttribute('aria-pressed', 'false');
    });
    const chosen = event && event.target ? event.target.closest('.mood-btn') : null;
    if (chosen) {
        chosen.classList.add('selected');
        chosen.setAttribute('aria-pressed', 'true');
    }
    
    saveState();
    
    setTimeout(() => {
        goToScreen('hoursScreen');
    }, 180);
}

// Hours Selection
function selectHours(hours) {
    state.hours = hours;
    
    document.querySelectorAll('.hours-btn').forEach(btn => {
        btn.classList.remove('selected');
        btn.setAttribute('aria-pressed', 'false');
    });
    const chosen = event && event.target ? event.target.closest('.hours-btn') : null;
    if (chosen) {
        chosen.classList.add('selected');
        chosen.setAttribute('aria-pressed', 'true');
    }
    
    saveState();
    
    setTimeout(() => {
        goToScreen('planScreen');
    }, 180);
}

// Plan Type Selection
function selectPlanType(type) {
    state.planType = type;
    // Record workflow type: 'own', 'generated', or 'timer' for the Just Timer flow
    recordWorkflowType(type === 'own' ? 'own' : (type === 'justTimer' ? 'timer' : 'generated'));
    
    document.querySelectorAll('.plan-btn').forEach(btn => {
        btn.classList.remove('selected');
        btn.setAttribute('aria-pressed', 'false');
    });
    const chosen = event && event.target ? event.target.closest('.plan-btn') : null;
    if (chosen) {
        chosen.classList.add('selected');
        chosen.setAttribute('aria-pressed', 'true');
    }
    
    saveState();
    
    // Route: tasks for normal flows, but if user selected Just Timer go directly to Simple Timer
    setTimeout(() => {
        if (type === 'justTimer') {
            // Go straight to the timer screen and show the simple timer input
            goToScreen('timerScreen');
            // Ensure simple mode is selected/shown
            selectTimerMode('simple');
        } else {
            goToScreen('tasksScreen');
        }
    }, 180);
}

// Tasks Management
function addTaskInput() {
    const formContainer = document.getElementById('taskFormContainer');
    if (formContainer) {
        formContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const name = document.getElementById('taskName');
    if (name) name.focus();
}

function clearTaskForm() {
    document.getElementById('taskName').value = '';
    document.getElementById('taskDeadline').value = '';
    document.getElementById('taskDuration').value = '';
    const typeEl = document.getElementById('taskType');
    if (typeEl) typeEl.value = 'task';
}

function saveTask() {
    const name = document.getElementById('taskName').value.trim();
    const deadline = document.getElementById('taskDeadline').value;
    const duration = parseFloat(document.getElementById('taskDuration').value);
    const type = (document.getElementById('taskType') && document.getElementById('taskType').value) || 'task';
    
    if (!name || !deadline || !duration) {
        alert('Please fill in all fields');
        return;
    }
    
    if (state.editingTaskId) {
        const existing = state.tasks.find(t => t.id === state.editingTaskId);
        if (existing) {
            existing.name = name;
            existing.deadline = new Date(deadline);
            existing.duration = duration;
            existing.type = type;
        }
        state.editingTaskId = null;
    } else {
        const task = {
            id: Date.now(),
            name,
            deadline: new Date(deadline),
            duration,
            type
        };
        state.tasks.push(task);
    }

    saveState();
    renderTasks();
    clearTaskForm();
    const saveBtn = document.querySelector('.save-btn');
    if (saveBtn) saveBtn.textContent = 'Save';

    precomputeSchedulePreview();
    goToScreen('tasksScreen');
    const nameInput = document.getElementById('taskName');
    if (nameInput) nameInput.focus();
}

function formatForDatetimeLocal(d) {
    if (!d) return '';
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function editTask(taskId) {
    const task = state.tasks.find(t => t.id === taskId);
    if (!task) return;

    state.editingTaskId = taskId;

    document.getElementById('taskName').value = task.name;
    document.getElementById('taskDeadline').value = formatForDatetimeLocal(new Date(task.deadline));
    document.getElementById('taskDuration').value = task.duration;
    if (document.getElementById('taskType')) document.getElementById('taskType').value = task.type || 'task';

    document.getElementById('taskFormContainer').style.display = 'block';
    const saveBtn = document.querySelector('.save-btn');
    if (saveBtn) saveBtn.textContent = 'Update Task';
    document.getElementById('taskName').focus();

    const formContainer = document.getElementById('taskFormContainer');
    if (formContainer) formContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function deleteTask(taskId) {
    state.tasks = state.tasks.filter(t => t.id !== taskId);
    saveState();
    renderTasks();
    precomputeSchedulePreview();
}

function renderTasks() {
    const tasksList = document.getElementById('tasksList');
    if (!tasksList) return;
    tasksList.innerHTML = '';

    const totalHours = state.tasks.reduce((s, t) => s + (t.duration || 0), 0) || 0;

    state.tasks.forEach(task => {
        const taskEl = document.createElement('div');
        taskEl.className = 'task-card';

        const deadline = new Date(task.deadline);
        const dateStr = isNaN(deadline.getTime()) ? '' : deadline.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const timeStr = isNaN(deadline.getTime()) ? '' : deadline.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

        const type = task.type || 'task';
        const percent = totalHours > 0 ? Math.round((task.duration / totalHours) * 100) : 0;
        const lateMarker = task.late ? '<span class="late">(LATE)</span>' : '';

        taskEl.innerHTML = `
            <div class="task-card-top">
                <div class="task-name">${escapeHtml(task.name)}</div>
                <div class="badge ${type}">${type === 'meeting' ? 'Meeting' : 'Task'}</div>
            </div>
            <div class="task-meta">${dateStr ? dateStr + ' • ' : ''}${timeStr ? timeStr + ' • ' : ''}${task.duration} hrs ${lateMarker}</div>

            <div class="task-progress" aria-hidden="true">
                <i style="width: ${percent}%;"></i>
            </div>

            <div class="task-footer">
                <div class="task-controls">
                    <button class="edit-btn" aria-label="Edit task ${escapeHtml(task.name)}" onclick="editTask(${task.id})">Edit</button>
                    <button class="delete-task-btn" aria-label="Delete task ${escapeHtml(task.name)}" onclick="deleteTask(${task.id})">Delete</button>
                </div>
            </div>
        `;

        tasksList.appendChild(taskEl);
    });
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Schedule Generation
function generateSchedule() {
    if (state.tasks.length === 0) {
        alert('Please add at least one task');
        return;
    }
    recordTasksAdded();
    
    if (state.planType === 'own') {
        // Own plan: just go to timer after tasks exist
        startTimer();
        return;
    }

    const scheduleContainer = document.getElementById('scheduleContainer');
    if (scheduleContainer) {
        scheduleContainer.innerHTML = '';
        for (let i = 0; i < 5; i++) {
            const s = document.createElement('div');
            s.className = 'skeleton';
            s.style.height = '48px';
            s.style.marginBottom = '10px';
            scheduleContainer.appendChild(s);
        }
    }

    setTimeout(() => {
        createSchedule();
        renderSchedule();
        goToScreen('scheduleScreen');
        precomputeSchedulePreview();
    }, 250);
}

function createSchedule() {
    state.schedule = [];
    if (!state.tasks || state.tasks.length === 0) return;

    // ---- basic helpers ----
    const toMidnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const sameDay = (a, b) =>
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate();

    // === Start boundary: "When do you want to start?" ===
    const now = new Date();
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    // Start from the user's chosen start date/time (or now if none)
    let startBoundary = state.startDate ? new Date(state.startDate) : new Date(now);

    // If user picked a day strictly before today, shift to today but keep their chosen time
    if (startBoundary < todayMid) {
        startBoundary = new Date(
            todayMid.getFullYear(),
            todayMid.getMonth(),
            todayMid.getDate(),
            startBoundary.getHours(),
            startBoundary.getMinutes()
        );
    }
    // If user picked today but an earlier time, KEEP it (do not override with "now")

    const hoursPerDay = state.hours || 8; // e.g., 7.5 for "7–8 hours"

    // Find latest deadline over all tasks
    let maxDeadline = new Date(Math.max(...state.tasks.map(t => new Date(t.deadline).getTime())));
    const maxDeadlineDate = toMidnight(maxDeadline);

    // Build day slots from startBoundary to maxDeadline
    const days = [];
    const firstDayMidnight = toMidnight(startBoundary);
    for (let d = new Date(firstDayMidnight); d <= maxDeadlineDate; d.setDate(d.getDate() + 1)) {
        const dayDate = new Date(d);
        const isFirst = sameDay(dayDate, startBoundary);
        const startHour = isFirst
            ? startBoundary.getHours() + startBoundary.getMinutes() / 60
            : 9; // default 9:00 for later days
        const endHour = startHour + hoursPerDay;
        days.push({
            date: dayDate,
            // list of free intervals [startHour, endHour)
            free: [[startHour, endHour]]
        });
    }

    function findDayIndexForDate(dt) {
        const dayMid = toMidnight(dt);
        for (let i = 0; i < days.length; i++) {
            if (sameDay(days[i].date, dayMid)) return i;
        }
        return -1;
    }

    // Subtract [removeStart, removeEnd) from an array of [s,e) intervals
    function subtractInterval(free, removeStart, removeEnd) {
        const out = [];
        for (const [s, e] of free) {
            if (removeEnd <= s || removeStart >= e) {
                // no overlap
                out.push([s, e]);
            } else {
                if (removeStart > s) out.push([s, removeStart]);
                if (removeEnd < e) out.push([removeEnd, e]);
            }
        }
        return out;
    }

    // Helper to push schedule entries for a block in hours
    function pushBlock(task, dayIndex, startHour, endHour, lateFlag) {
        const base = days[dayIndex].date;
        const start = new Date(
            base.getFullYear(),
            base.getMonth(),
            base.getDate(),
            Math.floor(startHour),
            Math.round((startHour % 1) * 60)
        );
        const durationMinutes = Math.round((endHour - startHour) * 60);
        state.schedule.push({
            name: task.name,
            start,
            duration: durationMinutes,
            deadline: task.deadline,
            type: task.type || 'task',
            late: !!lateFlag
        });
    }

    // ---- 1) Place meetings exactly at their times, and remove them from free slots ----
    const meetings = state.tasks
        .filter(t => t.type === 'meeting')
        .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));

    meetings.forEach(m => {
        const start = new Date(m.deadline);
        const dayIndex = findDayIndexForDate(start);
        const durHours = m.duration || 0;
        const startHour = start.getHours() + start.getMinutes() / 60;
        const endHour = startHour + durHours;

        if (dayIndex !== -1) {
            // Add meeting to schedule inside the planning window
            pushBlock(m, dayIndex, startHour, endHour, false);
            // Remove that time from the day's free intervals
            days[dayIndex].free = subtractInterval(days[dayIndex].free, startHour, endHour);
        } else {
            // If the meeting is outside the planning window, still show it
            state.schedule.push({
                name: m.name,
                start,
                duration: Math.round(durHours * 60),
                deadline: m.deadline,
                type: 'meeting',
                late: false
            });
        }
    });

    // ---- 2) Place flexible tasks (e.g., essay), filling from START → DEADLINE ----
    const flexTasks = state.tasks
        .filter(t => t.type !== 'meeting')
        .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));

    flexTasks.forEach(task => {
        let remainingHours = task.duration || 0;
        const deadline = new Date(task.deadline);
        const deadlineHour = deadline.getHours() + deadline.getMinutes() / 60;
        const lastDayIndex = findDayIndexForDate(deadline);
        if (lastDayIndex === -1) return; // deadline outside our range

        const blocks = [];
        const firstDayIndex = 0;

        // 2a) Try to place the ENTIRE task before the deadline,
        //     starting as early as possible (spread across earlier days).
        for (let di = firstDayIndex; di <= lastDayIndex && remainingHours > 0; di++) {
            const day = days[di];

            // Take day's free intervals; on the deadline day, clip them to end at deadlineHour
            let intervals = day.free
                .map(([s, e]) => {
                    let startH = s;
                    let endH = e;
                    if (di === lastDayIndex) endH = Math.min(endH, deadlineHour);
                    return endH > startH ? [startH, endH] : null;
                })
                .filter(Boolean);

            // EARLIEST FIRST: sort by interval start
            intervals.sort((a, b) => a[0] - b[0]);

            // Fill from the earliest available time on this day
            for (let k = 0; k < intervals.length && remainingHours > 0; k++) {
                let [s, e] = intervals[k];
                const available = e - s;
                if (available <= 0) continue;

                const take = Math.min(remainingHours, available);
                const blockStart = s;
                const blockEnd = s + take;

                blocks.push({ dayIndex: di, startHour: blockStart, endHour: blockEnd });
                remainingHours -= take;

                // Remove this block from the day's free slots
                day.free = subtractInterval(day.free, blockStart, blockEnd);
            }
        }

        const onTime = remainingHours <= 0;
        let isLate = !onTime;

        // 2b) If we STILL have leftover hours, put the remainder AFTER the deadline
        //     on the deadline day (this part is marked LATE).
        if (!onTime && remainingHours > 0) {
            const di = lastDayIndex;
            const startAfter = deadlineHour;
            const blockStart = startAfter;
            const blockEnd = startAfter + remainingHours;
            blocks.push({ dayIndex: di, startHour: blockStart, endHour: blockEnd });
            remainingHours = 0;
        }

        // Push blocks to schedule
        blocks.forEach(b => {
            pushBlock(task, b.dayIndex, b.startHour, b.endHour, isLate);
        });
    });

    // Final sort of schedule by start time for rendering
    state.schedule.sort((a, b) => a.start - b.start);
}



function renderSchedule() {
    const scheduleContainer = document.getElementById('scheduleContainer');
    if (!scheduleContainer) return;
    scheduleContainer.innerHTML = '';
    
    if (!state.schedule || state.schedule.length === 0) {
        scheduleContainer.innerHTML = '<p style="color: #cbd5e0;">No schedule generated</p>';
        return;
    }
    
    const scheduleByDay = groupScheduleByDay(state.schedule);
    
    Object.keys(scheduleByDay).forEach(dayKey => {
        const daySchedule = scheduleByDay[dayKey];
        const dayEl = document.createElement('div');
        dayEl.className = 'schedule-day';
        
        const dateObj = new Date(dayKey);
        const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
        const dateStr = dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        
        dayEl.innerHTML = `
            <div class="schedule-header">
                <div class="day-info">${dateStr}</div>
                <div class="day-info">${dayName}</div>
            </div>
            <div class="schedule-wrapper">
                <div class="timeline-column">
                    ${(() => {
                        let html = '';
                        for (let h = 0; h < 24; h++) {
                            const hour = h % 12 === 0 ? 12 : h % 12;
                            const ampm = h < 12 ? 'AM' : 'PM';
                            html += `<div class="timeline-hour">${hour}:00 ${ampm}</div>`;
                        }
                        return html;
                    })()}
                </div>
                <div class="schedule-grid">
                    ${(() => {
                        const expanded = [];
                        daySchedule.forEach(slot => {
                            const slotStart = new Date(slot.start);
                            const hours = Math.max(1, Math.ceil((slot.duration || 60) / 60));
                            for (let i = 0; i < hours; i++) {
                                const s = new Date(slotStart.getTime() + i * 60 * 60 * 1000);
                                expanded.push({ ...slot, start: s });
                            }
                        });
                        expanded.sort((a, b) => a.start - b.start);
                        return expanded.map(slot => {
                            const startTime = slot.start.toLocaleTimeString('en-US', {
                                hour: '2-digit', minute: '2-digit', hour12: true
                            });
                            const taskClass = slot.type === 'break'
                                ? 'task-break'
                                : `task-${slot.name.toLowerCase().replace(/\s+/g, '-')}`;
                            const lateMarker = slot.late ? ' <span style="color:#ffb4b4; font-weight:700;">(LATE)</span>' : '';
                            return `
                                <div class="schedule-slot" draggable="true">
                                    <div class="schedule-time">${startTime}</div>
                                    <div class="schedule-task ${taskClass}">${slot.name}${lateMarker}</div>
                                </div>
                            `;
                        }).join('');
                    })()}
                </div>
            </div>
        `;
        
        scheduleContainer.appendChild(dayEl);
    });
}

function groupScheduleByDay(schedule) {
    const byDay = {};
    schedule.forEach(slot => {
        const dayKey = slot.start.toDateString();
        if (!byDay[dayKey]) byDay[dayKey] = [];
        byDay[dayKey].push(slot);
    });
    
    const sortedByDay = {};
    Object.keys(byDay)
        .sort((a, b) => new Date(a) - new Date(b))
        .forEach(key => {
            sortedByDay[key] = byDay[key];
        });
    
    return sortedByDay;
}

function skipToTasks() {
    goToScreen('tasksScreen');
}

// State Persistence
function saveState() {
    const startInput = document.getElementById('startDate');
    const startTimeInput = document.getElementById('startTime');
    if (startInput && startInput.value) {
        const [y, m, d] = startInput.value.split('-').map(Number);
        let hh = 9, mm = 0;
        if (startTimeInput && startTimeInput.value) {
            [hh, mm] = startTimeInput.value.split(':').map(Number);
        }
        state.startDate = new Date(y, m - 1, d, hh || 9, mm || 0, 0, 0);
    }

    const stateToSave = {
        mood: state.mood,
        hours: state.hours,
        planType: state.planType,
        startDate: state.startDate ? state.startDate.toISOString() : null,
        tasks: state.tasks.map(t => ({
            id: t.id,
            name: t.name,
            deadline: t.deadline.toISOString(),
            duration: t.duration,
            type: t.type || 'task'
        }))
    };
    localStorage.setItem('moodstudyState', JSON.stringify(stateToSave));
}

function loadState() {
    const saved = localStorage.getItem('moodstudyState');
    if (saved) {
        const parsed = JSON.parse(saved);
        state.mood = parsed.mood;
        state.hours = parsed.hours;
        state.planType = parsed.planType;
        state.startDate = parsed.startDate ? new Date(parsed.startDate) : null;
        state.tasks = (parsed.tasks || []).map(t => ({
            id: t.id,
            name: t.name,
            deadline: new Date(t.deadline),
            duration: t.duration,
            type: t.type || 'task'
        }));
        renderTasks();
    }
}

// Drag and drop (optional)
document.addEventListener('dragstart', (e) => {
    if (e.target.classList.contains('schedule-slot')) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', e.target.textContent);
    }
});

document.addEventListener('dragover', (e) => {
    if (e.target.classList.contains('schedule-grid') || e.target.classList.contains('schedule-slot')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    }
});

document.addEventListener('drop', (e) => {
    if (e.target.classList.contains('schedule-slot')) {
        e.preventDefault();
        // Reorder logic could go here
    }
});

// ===== TIMER FUNCTIONS =====
function startTimer() {
    recordTimerStart();
    state.timerMode = null;
    goToScreen('timerScreen');
    document.getElementById('timerModeSelector').style.display = 'flex';
    document.getElementById('simpleDurationInput').style.display = 'none';
    document.getElementById('timerContent').style.display = 'none';
}

function selectTimerMode(mode) {
    state.timerMode = mode;
    recordTimerModeSelection(mode);
    recordSessionStart();
    state.timeElapsed = 0;
    state.currentSession = 'work';
    state.timerRunning = false;

    if (mode === 'pomodoro') {
        state.sessionDuration = state.pomodoroWork;
        state.originalSessionDuration = state.pomodoroWork;

        document.getElementById('timerModeSelector').style.display = 'none';
        document.getElementById('simpleDurationInput').style.display = 'none';
        document.getElementById('timerContent').style.display = 'block';
        
        if (state.tasks && state.tasks.length > 0) {
            state.currentTaskName = state.tasks[0].name;
        } else if (state.schedule && state.schedule.length > 0) {
            const firstTask = state.schedule.find(s => s.type === 'task');
            state.currentTaskName = firstTask ? firstTask.name : 'Focus Time';
        } else {
            state.currentTaskName = 'Focus Time';
        }

        document.getElementById('currentTaskName').textContent = state.currentTaskName;
        document.getElementById('sessionLabel').textContent = 'Work';
        updateTimerDisplay();
    } else if (mode === 'simple') {
        document.getElementById('timerModeSelector').style.display = 'none';
        document.getElementById('simpleDurationInput').style.display = 'block';
        document.getElementById('timerContent').style.display = 'none';
        
        const taskSelector = document.getElementById('taskSelector');
        taskSelector.innerHTML = '<option value="">-- Select a task --</option>';
        state.tasks.forEach(task => {
            const option = document.createElement('option');
            option.value = task.name;
            option.textContent = task.name;
            taskSelector.appendChild(option);
        });
        
        taskSelector.focus();
    }
}

function startSimpleTimer() {
    const selectedTask = document.getElementById('taskSelector').value;
    const minutes = parseInt(document.getElementById('simpleDuration').value, 10);

    // Task is OPTIONAL now – only validate minutes
    if (!minutes || minutes < 1 || minutes > 480) {
        alert('Please enter a valid duration (1-480 minutes)');
        return;
    }

    recordSessionStart();
    state.sessionDuration = minutes * 60;
    state.originalSessionDuration = state.sessionDuration;
    state.timeElapsed = 0;
    state.currentSession = 'work';
    state.timerRunning = false;

    // If no task selected, just use a generic label
    state.currentTaskName = selectedTask || 'Focus Time';

    document.getElementById('timerModeSelector').style.display = 'none';
    document.getElementById('simpleDurationInput').style.display = 'none';
    document.getElementById('timerContent').style.display = 'block';

    document.getElementById('currentTaskName').textContent = state.currentTaskName;
    document.getElementById('sessionLabel').textContent = 'Work';
    updateTimerDisplay();
}


function toggleTimer() {
    state.timerRunning = !state.timerRunning;
    const btn = document.getElementById('playPauseBtn');
    
    if (state.timerRunning) {
        recordSessionStart();
        recordPauseResume();
        btn.textContent = 'Pause';
        startTimerInterval();
    } else {
        recordPauseResume();
        btn.textContent = 'Resume';
        clearInterval(state.timerInterval);
    }
}

function startTimerInterval() {
    clearInterval(state.timerInterval);
    state.timerInterval = setInterval(() => {
        if (state.timeElapsed < state.sessionDuration) {
            state.timeElapsed++;
            if (state.timerMode === 'pomodoro' && state.timeElapsed >= state.sessionDuration) {
                playAlert();
                if (state.currentSession === 'work') {
                    state.currentSession = 'break';
                    state.sessionDuration = state.pomodoroBreak;
                    state.timeElapsed = 0;
                    document.getElementById('sessionLabel').textContent = 'Break Time 🎉';
                } else {
                    state.currentSession = 'work';
                    state.sessionDuration = state.pomodoroWork;
                    state.timeElapsed = 0;
                    document.getElementById('sessionLabel').textContent = 'Work';
                }
            }
            updateTimerDisplay();
        } else {
            updateTimerDisplay();
        }
    }, 1000);
}

function updateTimerDisplay() {
    let remaining = state.sessionDuration - state.timeElapsed;
    if (remaining < 0) remaining = 0;
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    document.getElementById('timerDisplay').textContent =
        `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

    const totalMin = Math.floor(state.timeElapsed / 60);
    const totalSec = state.timeElapsed % 60;
    document.getElementById('totalTime').textContent =
        `${String(totalMin).padStart(2, '0')}:${String(totalSec).padStart(2, '0')}`;

    const circumference = 596; // 2 * Math.PI * 95
    const progress = (state.sessionDuration > 0)
        ? Math.min(state.timeElapsed / state.sessionDuration, 1)
        : 0;
    const offset = circumference * (1 - progress);
    document.getElementById('timerProgress').style.strokeDashoffset = offset;
}

function resetTimer() {
    clearInterval(state.timerInterval);
    state.timerRunning = false;
    state.timeElapsed = 0;
    state.currentSession = 'work';

    if (state.originalSessionDuration && state.originalSessionDuration > 0) {
        state.sessionDuration = state.originalSessionDuration;
    } else if (state.timerMode === 'pomodoro') {
        state.sessionDuration = state.pomodoroWork;
    } else {
        state.sessionDuration = 0;
    }

    document.getElementById('playPauseBtn').textContent = 'Start';
    document.getElementById('sessionLabel').textContent = 'Work';
    updateTimerDisplay();
}

function endTimer() {
    clearInterval(state.timerInterval);
    state.timerRunning = false;
    recordSessionEnd();
    state.timerMode = null;
    showCongrats(() => {
        goToScreen('surveyScreen');
    });
}

function showCongrats(callback) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const overlay = document.createElement('div');
    overlay.className = 'congrats-overlay';

    const card = document.createElement('div');
    card.className = 'congrats-card';

    const badge = document.createElement('div');
    badge.className = 'congrats-badge';
    badge.textContent = 'Nice!';

    const text = document.createElement('div');
    text.className = 'congrats-text';
    text.textContent = 'Great work — session complete';

    card.appendChild(badge);
    card.appendChild(text);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    const duration = reduce ? 0 : 700;

    if (reduce) {
        document.body.removeChild(overlay);
        if (typeof callback === 'function') callback();
        return;
    }

    setTimeout(() => {
        overlay.style.transition = 'opacity 240ms ease';
        overlay.style.opacity = '0';
        setTimeout(() => {
            if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
            if (typeof callback === 'function') callback();
        }, 260);
    }, duration);
}

function playAlert() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const audioContext = new AudioCtx();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    oscillator.frequency.value = 800;
    oscillator.type = 'sine';

    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);

    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.5);
}
