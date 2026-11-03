"""Immutable performance fixture copied from e149664; not imported by the application."""
def sync_coupons_logic(db: Session):
    lock_catalog_sync(db)
    skip_amount = random.randint(0, 80)
    items = fetch_catalog(skip_amount)
    
    db.query(Product).filter(Product.category == "COUPON").update({"is_active": False})
    
    added = 0
    for item in items:
        existing = db.query(Product).filter(Product.name == item["title"], Product.category == "COUPON").first()
        if existing:
            existing.price = int(item["price"] * 100)
            existing.image_url = item["thumbnail"]
            existing.is_active = True
        else:
            db.add(Product(
                name=item["title"],
                description=item["description"][:50] + "...",
                price=int(item["price"] * 100),
                image_url=item["thumbnail"],
                category="COUPON",
                is_active=True
            ))
        added += 1
    db.commit()
    return added
