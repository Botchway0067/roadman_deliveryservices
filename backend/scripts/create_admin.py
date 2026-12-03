import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.session import SessionLocal
from app.models.user import User
from app.models.enums import UserRole
from app.core.security import hash_password

db = SessionLocal()

existing = db.query(User).filter(User.email == 'admin@roadman.com').first()
if existing:
    print(f'Admin already exists: {existing.email}')
else:
    user = User(
        email='admin@roadman.com',
        full_name='Admin',
        hashed_password=hash_password('ChangeMe123!'),
        role=UserRole.ADMIN,
        is_verified=True,
    )
    db.add(user)
    db.commit()
    print(f'Admin created: {user.email}  role={user.role.value}')

db.close()
