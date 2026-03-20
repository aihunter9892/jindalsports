import os
from datetime import datetime, time, timedelta

from flask import Flask, render_template, request, jsonify
from flask_sqlalchemy import SQLAlchemy

app = Flask(__name__)
if os.environ.get('VERCEL'):
    db_path = '/tmp/bookings.db'
else:
    db_path = os.path.join(os.path.abspath(os.path.dirname(__file__)), 'bookings.db')
app.config['SQLALCHEMY_DATABASE_URI'] = f'sqlite:///{db_path}'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db = SQLAlchemy(app)

class Booking(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), nullable=False)
    game = db.Column(db.String(50), nullable=False) # 'tennis', 'cricket', 'football'
    date = db.Column(db.String(10), nullable=False) # 'YYYY-MM-DD'
    start_time = db.Column(db.String(5), nullable=False) # 'HH:MM'
    end_time = db.Column(db.String(5), nullable=False) # 'HH:MM'

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'email': self.email,
            'game': self.game,
            'date': self.date,
            'start_time': self.start_time,
            'end_time': self.end_time
        }

with app.app_context():
    db.create_all()

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/bookings', methods=['GET'])
def get_bookings():
    date = request.args.get('date')
    game = request.args.get('game')
    
    query = Booking.query
    if date:
        query = query.filter_by(date=date)
    if game:
        query = query.filter_by(game=game)
        
    bookings = query.all()
    return jsonify([b.to_dict() for b in bookings])

@app.route('/api/bookings', methods=['POST'])
def create_booking():
    data = request.json
    name = data.get('name')
    email = data.get('email')
    game = data.get('game')
    date = data.get('date')
    start_time_str = data.get('start_time')
    duration_mins = data.get('duration') # 30 or 60

    if not all([name, email, game, date, start_time_str, duration_mins]):
        return jsonify({'error': 'Missing required fields'}), 400

    # Calculate end time
    try:
        sh, sm = map(int, start_time_str.split(':'))
        start_td = timedelta(hours=sh, minutes=sm)
        end_td = start_td + timedelta(minutes=int(duration_mins))
        
        # Convert back to HH:MM format
        eh, em = divmod(end_td.seconds // 60, 60)
        end_time_str = f"{eh:02d}:{em:02d}"
    except Exception as e:
        return jsonify({'error': 'Invalid time format'}), 400

    # Ensure valid durations
    if duration_mins not in [30, 60]:
        return jsonify({'error': 'Duration must be 30 or 60 mins'}), 400

    # Check for overlaps
    # A new booking overlaps an existing one if the new start time is before the existing end time,
    # AND the new end time is after the existing start time.
    existing_bookings = Booking.query.filter_by(date=date, game=game).all()
    for b in existing_bookings:
        if (start_time_str < b.end_time) and (end_time_str > b.start_time):
            return jsonify({'error': 'Time slots overlap with an existing booking.'}), 409

    # Create new booking
    new_booking = Booking(
        name=name,
        email=email,
        game=game,
        date=date,
        start_time=start_time_str,
        end_time=end_time_str
    )
    db.session.add(new_booking)
    db.session.commit()

    return jsonify({'message': 'Booking successful!', 'booking': new_booking.to_dict()}), 201

if __name__ == '__main__':
    app.run(debug=True, port=5000)
