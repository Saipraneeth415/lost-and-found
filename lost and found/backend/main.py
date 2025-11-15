from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlmodel import SQLModel, Field, Session, create_engine, select
from typing import Optional, List
from datetime import datetime
import os, shutil, uuid

# ===================== DB Models =====================

class Item(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    type: str                      # "lost" | "found"
    title: str
    description: Optional[str] = None
    contact: str
    image_path: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    resolved: bool = Field(default=False)

# Output model (shape matches the frontend)
from pydantic import BaseModel

class ItemOut(BaseModel):
    _id: int
    type: str
    title: str
    description: Optional[str] = None
    contact: str
    imageUrl: Optional[str] = None
    createdAt: datetime
    resolved: bool

    class Config:
        from_attributes = True

# ===================== App Setup =====================

DB_URL = "sqlite:///data.db"
engine = create_engine(DB_URL, echo=False)

def to_out(item: Item) -> ItemOut:
    return ItemOut(
        _id=item.id,
        type=item.type,
        title=item.title,
        description=item.description,
        contact=item.contact,
        imageUrl=(f"/uploads/{os.path.basename(item.image_path)}" if item.image_path else None),
        createdAt=item.created_at,
        resolved=item.resolved,
    )

app = FastAPI(title="Lost & Found API", version="1.0")

# CORS (open during dev)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Static uploads
UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# ===================== Startup & Seed =====================

@app.on_event("startup")
def on_startup():
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        # seed only when empty
        existing = session.exec(select(Item).limit(1)).first()
        if existing:
            return
        demo_items = [
            Item(type="lost",  title="Black Wallet",
                 description="Lost near cafeteria yesterday ~5 PM. Silver emblem.",
                 contact="+91 98xxxxxxx1"),
            Item(type="found", title="Earbuds (white case)",
                 description="Found in Library 2F reading area.",
                 contact="helper@example.com"),
            Item(type="lost",  title="Blue Wildcraft Backpack",
                 description="Left in C-203 after class.",
                 contact="+91 98xxxxxxx2"),
            Item(type="found", title="ID Card: 'S. Praneeth'",
                 description="Picked near main gate. Will return with verification.",
                 contact="security@campus.edu"),
        ]
        for it in demo_items:
            session.add(it)
        session.commit()
        print("✅ Seeded demo items")

# ===================== Routes =====================

@app.get("/api/items", response_model=List[ItemOut])
def list_items():
    with Session(engine) as session:
        items = session.exec(select(Item).order_by(Item.created_at.desc())).all()
        return [to_out(it) for it in items]

@app.post("/api/items", response_model=ItemOut)
async def create_item(
    title: str = Form(...),
    contact: str = Form(...),
    type: str = Form(...),
    description: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
):
    if type not in {"lost", "found"}:
        raise HTTPException(status_code=422, detail="type must be 'lost' or 'found'")

    img_path = None
    if image:
        ext = os.path.splitext(image.filename or "")[1].lower()
        if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
            ext = ".jpg"
        fname = f"{uuid.uuid4().hex}{ext}"
        img_path = os.path.join(UPLOAD_DIR, fname)
        with open(img_path, "wb") as f:
            shutil.copyfileobj(image.file, f)

    doc = Item(
        type=type,
        title=title.strip(),
        description=(description or "").strip() or None,
        contact=contact.strip(),
        image_path=img_path,
    )
    with Session(engine) as session:
        session.add(doc)
        session.commit()
        session.refresh(doc)
        return to_out(doc)

@app.put("/api/items/{item_id}/resolve")
def toggle_resolve(item_id: int):
    with Session(engine) as session:
        it = session.get(Item, item_id)
        if not it:
            raise HTTPException(status_code=404, detail="Item not found")
        it.resolved = not it.resolved
        session.add(it)
        session.commit()
        session.refresh(it)
        return {"ok": True, "resolved": it.resolved}

@app.delete("/api/items/{item_id}")
def delete_item(item_id: int):
    with Session(engine) as session:
        it = session.get(Item, item_id)
        if not it:
            raise HTTPException(status_code=404, detail="Item not found")
        if it.image_path and os.path.exists(it.image_path):
            try: os.remove(it.image_path)
            except Exception: pass
        session.delete(it)
        session.commit()
        return {"ok": True}
