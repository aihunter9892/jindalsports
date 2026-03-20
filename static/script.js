document.addEventListener('DOMContentLoaded', () => {

    const form = document.getElementById('booking-form');
    const dateSelect = document.getElementById('date-select');
    const gameRadios = document.getElementsByName('game');
    const durationRadios = document.getElementsByName('duration');
    const slotsContainer = document.getElementById('slots-container');
    const bookBtn = document.getElementById('book-btn');
    const feedbackMsg = document.getElementById('feedback-msg'); // Wait, ID in HTML is booking-feedback
    const feedbackContainer = document.getElementById('booking-feedback');

    // State Variables
    let selectedSlot = null;
    let selectedDuration = 30; // default
    let bookingsCache = []; // Store today's fetched bookings
    const START_HOUR = 6;  // 6 AM
    const END_HOUR = 22;   // 10 PM
    const SLOT_MINUTES = 30;

    // Set Date input minimum to today
    const tzoffset = (new Date()).getTimezoneOffset() * 60000;
    const today = (new Date(Date.now() - tzoffset)).toISOString().split('T')[0];
    dateSelect.min = today;
    dateSelect.value = today; // Also select today initially

    // Initialize State Event Listeners
    dateSelect.addEventListener('change', fetchBookingsAndRender);
    
    // Bind to all game inputs
    for (const radio of gameRadios) {
        radio.addEventListener('change', fetchBookingsAndRender);
    }
    
    // Bind to all duration inputs, re-render constraints or selection logic
    for (const radio of durationRadios) {
        radio.addEventListener('change', (e) => {
            selectedDuration = parseInt(e.target.value);
            // Re-render UI to adapt to new duration
            if (dateSelect.value) {
               renderSlots(); 
            }
        });
    }

    // Helper: Convert "HH:MM" to minutes for easier calculation
    function timeToMins(timeStr) {
        const parts = timeStr.split(':');
        return parseInt(parts[0]) * 60 + parseInt(parts[1]);
    }

    function minsToTime(mins) {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    }

    async function fetchBookingsAndRender() {
        const date = dateSelect.value;
        const game = document.querySelector('input[name="game"]:checked').value;
        
        if (!date) return;

        const bannerDate = document.getElementById('banner-date');
        if (bannerDate) {
            bannerDate.textContent = new Date(date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
        }

        slotsContainer.innerHTML = '<div class="empty-state"><div class="loading"></div><p>Fetching schedule...</p></div>';
        bookBtn.disabled = true;
        bookBtn.innerHTML = 'Select a Slot to Book <i class="ri-arrow-right-line"></i>';
        selectedSlot = null;

        try {
            const response = await fetch(`/api/bookings?date=${date}&game=${game}`);
            if (response.ok) {
                bookingsCache = await response.json();
                renderSlots();
            } else {
                throw new Error("Failed to load schedule.");
            }
        } catch (error) {
            slotsContainer.innerHTML = `<div class="empty-state"><i class="ri-error-warning-line"></i><p>Error loading slots.</p></div>`;
        }
    }

    function renderSlots() {
        slotsContainer.innerHTML = '';
        const allSlotsCount = ((END_HOUR - START_HOUR) * 60) / SLOT_MINUTES;
        selectedSlot = null;
        bookBtn.disabled = true;
        
        // Mark all busy slots on a minute timeline
        // to easily block unavailable future slots.
        let isBusy = new Array(24 * 60).fill(false);
        for(const b of bookingsCache) {
            let sStart = timeToMins(b.start_time);
            let sEnd = timeToMins(b.end_time);
            for(let i = sStart; i < sEnd; i++) {
                isBusy[i] = true;
            }
        }

        // Loop chunks to render buttons
        for (let i = 0; i < allSlotsCount; i++) {
            const currentMins = (START_HOUR * 60) + (i * SLOT_MINUTES);
            const endTimeMins = currentMins + selectedDuration; // e.g., +30 or +60

            // Format UI Text
            const h = Math.floor(currentMins / 60);
            const lh = h % 12 === 0 ? 12 : h % 12;
            const ampm = h < 12 ? 'AM' : 'PM';
            const mm = (currentMins % 60).toString().padStart(2, '0');
            const timeUI = `${lh}:${mm} ${ampm}`;

            // Check if THIS specific button timeslot is available based on selectedDuration
            let slotBooked = false;
            if (endTimeMins > (END_HOUR * 60)) {
                // Out of business bounds
                slotBooked = true;
            } else {
                for (let min = currentMins; min < endTimeMins; min++) {
                    if (isBusy[min]) {
                        slotBooked = true;
                        break;
                    }
                }
            }

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `slot-btn ${slotBooked ? 'booked' : 'free'}`;
            btn.disabled = slotBooked;
            
            // Text Node structure
            btn.innerHTML = `
                <div class="slot-top">
                    <span class="slot-label">${selectedDuration} min</span>
                    <i class="ri-clipboard-line"></i>
                </div>
                <div class="slot-time">${timeUI}</div>
                <div class="slot-bottom">
                    <span>Status</span>
                    <span class="status-text">${slotBooked ? 'Unavailable' : 'Available'}</span>
                </div>
            `;

            if (!slotBooked) {
                btn.addEventListener('click', () => {
                   handleSlotSelection(btn, currentMins); 
                });
            }

            slotsContainer.appendChild(btn);
        }
    }

    function handleSlotSelection(btnElement, startMins) {
        // Deselect Previous
        const prev = document.querySelector('.slot-btn.selected');
        if (prev) {
            prev.classList.remove('selected');
        }

        btnElement.classList.add('selected');
        selectedSlot = minsToTime(startMins);

        bookBtn.disabled = false;
        bookBtn.innerHTML = `Confirm Booking at ${btnElement.querySelector('.slot-time').innerText} <i class="ri-check-line"></i>`;
    }

    function showFeedback(msg, isSuccess) {
        feedbackContainer.textContent = msg;
        feedbackContainer.className = `feedback-msg ${isSuccess ? 'success' : 'error'}`;
        setTimeout(() => {
            feedbackContainer.style.display = 'none';
        }, 5000); // 5 sec hide
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        if (!selectedSlot) {
            alert('Please select a time slot.');
            return;
        }

        const payload = {
            name: document.getElementById('guest-name').value,
            email: document.getElementById('guest-email').value,
            game: document.querySelector('input[name="game"]:checked').value,
            date: dateSelect.value,
            start_time: selectedSlot,
            duration: selectedDuration
        };

        const origBtnText = bookBtn.innerHTML;
        bookBtn.innerHTML = '<span class="loading" style="margin:0; width:16px; height:16px;"></span> Processing...';
        bookBtn.disabled = true;

        try {
            const resp = await fetch('/api/bookings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (resp.ok) {
                const data = await resp.json();
                showFeedback("✅ " + data.message, true);
                
                // Clear Form partials
                document.getElementById('guest-name').value = '';
                document.getElementById('guest-email').value = '';

                // Refresh slots
                fetchBookingsAndRender();
            } else {
                const data = await resp.json();
                showFeedback("❌ " + data.error, false);
                bookBtn.disabled = false;
                bookBtn.innerHTML = origBtnText;
            }
        } catch (error) {
            showFeedback("❌ Server Connection Error", false);
            bookBtn.disabled = false;
            bookBtn.innerHTML = origBtnText;
        }
    });

    // Initial Trigger on load
    fetchBookingsAndRender();

});
