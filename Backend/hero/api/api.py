from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from uuid import UUID

from app.cache import public_cache
from database.database import get_db
from logs.service.service import create_user_action_log

from hero.service.service import (
    get_heroes,
    get_hero_by_id,
    get_hero_by_uuid,
    create_hero,
    update_hero,
    delete_hero,
    order_heroes,
    get_heroes_by_type,
    serialize_hero_media,
)

from hero.schema.schema import HeroOut, HeroCreate, HeroOrder, HeroUpdate
from admin.service.access import require_area
from upload.phone_photo import phone_photo_response

router = APIRouter(prefix="/heroes", tags=["heroes"])


@router.get("/", response_model=List[HeroOut], dependencies=[Depends(public_cache)])
def list_heroes(
    skip: int = 0,
    limit: int = 50,
    db: Session = Depends(get_db),
):
    return [serialize_hero_media(hero) for hero in get_heroes(db, skip=skip, limit=limit)]


@router.get("/{hero_id}", response_model=HeroOut)
def read_hero(
    hero_id: int,
    db: Session = Depends(get_db),
):
    db_hero = get_hero_by_id(db, hero_id)

    if not db_hero:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hero not found",
        )

    return serialize_hero_media(db_hero)


@router.get("/{hero_id}/phone.webp", include_in_schema=False)
def hero_phone_photo(hero_id: int, db: Session = Depends(get_db)):
    """The banner photo, cropped and sized for phones (about 100 KB instead of 450)."""
    hero = get_hero_by_id(db, hero_id)
    if not hero:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hero not found")
    return phone_photo_response(hero.thumbnail_image_url)


@router.get("/by-uuid/{hero_uuid}", response_model=HeroOut)
def read_hero_by_uuid(
    hero_uuid: UUID,
    db: Session = Depends(get_db),
):
    db_hero = get_hero_by_uuid(db, hero_uuid)

    if not db_hero:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hero not found",
        )

    return serialize_hero_media(db_hero)


@router.get("/by-type/{hero_type}", response_model=List[HeroOut], dependencies=[Depends(public_cache)])
def read_heroes_by_type(
    hero_type: str,
    db: Session = Depends(get_db),
):
    # A page with no banners yet is a normal empty list, not an error.
    heroes = get_heroes_by_type(db, hero_type)
    return [serialize_hero_media(hero) for hero in heroes]


@router.post("/", response_model=HeroOut, status_code=status.HTTP_200_OK)
def create_new_hero(
    payload: HeroCreate,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("heroes")),
):
    try:
        created = create_hero(db, payload)

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="HERO_CREATED",
            entity="HERO",
            entity_id=str(created.id),
            description=f"Hero '{created.title}' was created successfully",
        )

        return serialize_hero_media(created)

    except Exception:
        db.rollback()

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="HERO_CREATED",
            entity="HERO",
            description="Failed to create hero",
        )

        raise


@router.put("/order", status_code=status.HTTP_204_NO_CONTENT)
def set_hero_order(
    payload: HeroOrder,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("heroes")),
):
    order_heroes(db, payload.ids)
    create_user_action_log(
        db=db,
        user_id=admin_id,
        action="HERO_ORDER",
        entity="HERO",
        description="Changed the order of the banners",
    )


@router.put("/{hero_id}", response_model=HeroOut)
def update_existing_hero(
    hero_id: int,
    payload: HeroUpdate,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("heroes")),
):
    db_hero = get_hero_by_id(db, hero_id)

    if not db_hero:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hero not found",
        )

    hero_title = db_hero.title

    try:
        updated = update_hero(db, db_hero, payload)

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="HERO_UPDATED",
            entity="HERO",
            entity_id=str(updated.id),
            description=f"Hero '{updated.title}' was updated successfully",
        )

        return serialize_hero_media(updated)

    except Exception:
        db.rollback()

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="HERO_UPDATED",
            entity="HERO",
            entity_id=str(hero_id),
            description=f"Failed to update hero '{hero_title}'",
        )

        raise


@router.delete("/{hero_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_hero(
    hero_id: int,
    db: Session = Depends(get_db),
    admin_id: str = Depends(require_area("heroes")),
):
    db_hero = get_hero_by_id(db, hero_id)

    if not db_hero:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Hero not found",
        )

    hero_title = db_hero.title

    try:
        delete_hero(db, db_hero)

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="HERO_DELETED",
            entity="HERO",
            entity_id=str(hero_id),
            description=f"Hero '{hero_title}' was deleted successfully",
        )

        return

    except Exception:
        db.rollback()

        create_user_action_log(
            db=db,
            user_id=admin_id,
            action="HERO_DELETED",
            entity="HERO",
            entity_id=str(hero_id),
            description=f"Failed to delete hero '{hero_title}'",
        )

        raise
