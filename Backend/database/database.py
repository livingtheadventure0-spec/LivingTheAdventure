import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.ext.declarative import declarative_base

# Load environment variables
load_dotenv()

# Read from .env
# HOST_NAME = os.getenv("HOST_NAME")
# PORT = os.getenv("PORT")
# USERNAME = os.getenv("USERNAME")
# PASSWORD = os.getenv("PASSWORD")
# DATABASE = os.getenv("DATABASE")

# PostgreSQL connection URL
# DATABASE_URL = f"postgresql+psycopg2://{USERNAME}:{PASSWORD}@{HOST_NAME}:{PORT}/{DATABASE}"

# Vercel DataBase 
DATABASE_URL = os.getenv("DATABASE_URL")
# Create engine
# On AWS each copy of the API answers one request at a time, so it keeps only one
# connection open (DB_POOL_SIZE=1): the small database can't hold many.
engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_recycle=300,
    pool_size=int(os.getenv("DB_POOL_SIZE", "5")),
    max_overflow=int(os.getenv("DB_MAX_OVERFLOW", "10")),
)

# SessionLocal for DB interaction
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Dependency to get DB session
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

Base = declarative_base()