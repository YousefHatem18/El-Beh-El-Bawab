import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
from app.core.config import BASE_DIR, DB_PATH
from app.core.security import hash_password

MIGRATIONS_DIR = BASE_DIR / "migrations"


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


@contextmanager
def get_db() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Run SQL migrations in order and seed initial development data if empty."""
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version TEXT PRIMARY KEY,
                applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            """
        )
        applied = {
            row["version"]
            for row in conn.execute("SELECT version FROM schema_migrations;").fetchall()
        }
        for sql_file in sorted(MIGRATIONS_DIR.glob("*.sql")):
            version = sql_file.stem
            if version not in applied:
                sql_script = sql_file.read_text(encoding="utf-8")
                conn.executescript(sql_script)
                conn.execute(
                    "INSERT INTO schema_migrations (version) VALUES (?);",
                    (version,),
                )

        if conn.execute("SELECT COUNT(*) AS c FROM service_categories;").fetchone()["c"] == 0:
            _seed_categories(conn)

        if conn.execute("SELECT COUNT(*) AS c FROM buildings;").fetchone()["c"] == 0:
            _seed_initial_data(conn)


def _seed_categories(conn: sqlite3.Connection) -> None:
    """Seed the 11 core service categories with dynamic form schemas."""
    categories = [
        (
            "groceries",
            "طلبات السوبرماركت والبقالة",
            "Groceries & Supermarket",
            "🛒",
            "شراء طلبات السوبرماركت، الفرن، الخضار والفاكهة وتوصيلها لباب الشقة",
            [
                {"key": "products_list", "label_ar": "الأصناف والكميات المطلوبة", "label_en": "Products & Quantities", "type": "textarea", "required": True, "placeholder": "مثال: ٢ لتر لبن جهينة + ١٠ أرغفة عيش بلدي + كرتونة بيض"},
                {"key": "preferred_brands", "label_ar": "الماركات المفضلة (اختياري)", "label_en": "Preferred Brands", "type": "text", "required": False, "placeholder": "مثال: جهينة، المراعي، الضحى"},
                {"key": "preferred_store", "label_ar": "السوبرماركت المفضل", "label_en": "Preferred Store", "type": "text", "required": False, "placeholder": "مثال: سوبرماركت سعودي أو أقرب فرن"},
                {"key": "allow_substitutions", "label_ar": "في حالة عدم توفر صنف", "label_en": "Substitutions", "type": "select", "required": True, "options": ["استبدال بماركة مشابهة", "الاتصال بي قبل الشراء", "إلغاء الصنف غير المتوفر"]},
            ],
            1,
        ),
        (
            "pharmacy",
            "الصيدلية وتوصيل الأدوية",
            "Pharmacy & Medicine",
            "💊",
            "إحضار الأدوية والروشتات ومستلزمات الصيدلية بسرعة وأمان",
            [
                {"key": "medicine_names", "label_ar": "أسماء الأدوية والتركيز", "label_en": "Medicines & Dosage", "type": "textarea", "required": True, "placeholder": "مثال: بنادول إكسترا علبة + فيتامين سي فوار"},
                {"key": "has_prescription", "label_ar": "هل يوجد روشتة أو صورة دواء؟", "label_en": "Prescription Available", "type": "select", "required": True, "options": ["لا، أسماء أدوية واضحة", "نعم، سأرفق صورة الروشتة", "استبدال بالمثيل لو مش متوفر"]},
                {"key": "preferred_pharmacy", "label_ar": "اسم الصيدلية المفضلة", "label_en": "Preferred Pharmacy", "type": "text", "required": False, "placeholder": "مثال: العزبي / سيف / صيدلية الشارع"},
            ],
            2,
        ),
        (
            "gas_cylinder",
            "تغيير أنبوبة البوتاجاز",
            "Gas Cylinder Replacement",
            "🔥",
            "تبديل أنبوبة البوتاجاز والتركيب وفحص المنظم والجلدة",
            [
                {"key": "service_mode", "label_ar": "نوع الخدمة المطلوبة", "label_en": "Service Type", "type": "select", "required": True, "options": ["شراء/تبديل أنبوبة جديدة + تركيب", "تركيب أنبوبة موجودة فقط"]},
                {"key": "has_existing_cylinder", "label_ar": "هل لديك أنبوبة فارغة للتبديل؟", "label_en": "Have Empty Cylinder?", "type": "select", "required": True, "options": ["نعم، عندي أنبوبة فاضية", "لا، أحتاج أنبوبة جديدة بالكامل"]},
                {"key": "need_regulator_check", "label_ar": "هل تحتاج فحص المنظم والخرطوم؟", "label_en": "Regulator Inspection?", "type": "select", "required": True, "options": ["نعم، فحص المنظم وتغيير الجلدة", "لا، تركيب عادي فقط"]},
            ],
            3,
        ),
        (
            "plumbing",
            "صيانة السباكة",
            "Plumbing Maintenance",
            "🔧",
            "إصلاح تسريبات المياه، الخلاطات، السيفونات، وتوصيل الفلاتر",
            [
                {"key": "issue_location", "label_ar": "مكان العطل", "label_en": "Location", "type": "select", "required": True, "options": ["المطبخ", "الحمام الرئيسي", "حمام الضيوف", "منور / خط عمومي"]},
                {"key": "leak_severity", "label_ar": "شدة المشكلة", "label_en": "Severity", "type": "select", "required": True, "options": ["تنقيط بسيط", "تسريب مستمر يحتاج إغلاق المحبس", "انسداد صرف"]},
                {"key": "need_spare_parts", "label_ar": "هل تحتاج إحضار قطع غيار؟", "label_en": "Need Spare Parts?", "type": "select", "required": False, "options": ["معاينة أولاً ثم شراء القطع", "محتاج ليّ / جلدة / محبس"]},
            ],
            4,
        ),
        (
            "electrical",
            "صيانة الكهرباء",
            "Electrical Maintenance",
            "⚡",
            "إصلاح المفاتيح، الفيش، القواطع الكهربائية، وتركيب الإضاءة",
            [
                {"key": "electrical_issue", "label_ar": "نوع العطل الكهربائي", "label_en": "Issue Type", "type": "select", "required": True, "options": ["تغيير لمبات / إضاءة", "إصلاح فيشة أو مفتاح", "فصل في لوحة المفاتيح", "توصيل جهاز منزلي"]},
                {"key": "power_off_needed", "label_ar": "هل الكهرباء فاصلة حالياً؟", "label_en": "Power Off?", "type": "select", "required": True, "options": ["لا، جزء محدد فقط", "نعم، القاطع الرئيسي بيفصل"]},
            ],
            5,
        ),
        (
            "cleaning",
            "تنظيف المنازل والسلالم",
            "Cleaning Services",
            "🧹",
            "تنظيف الشقة، البلكونة، مسح السلم، أو تنظيف بعد الصيانة",
            [
                {"key": "cleaning_scope", "label_ar": "نطاق التنظيف", "label_en": "Cleaning Scope", "type": "select", "required": True, "options": ["تنظيف شامل للشقة", "تنظيف مطبخ وحمامات", "مسح بلكونة / شبابيك", "تنظيف مدخل / سلم"]},
                {"key": "supplies_available", "label_ar": "مواد التنظيف", "label_en": "Cleaning Supplies", "type": "select", "required": True, "options": ["متوفرة عندي بالشقة", "مقدم الخدمة يحضر الأدوات والمواد"]},
            ],
            6,
        ),
        (
            "car_wash",
            "غسيل السيارات بالجراج",
            "Car Washing",
            "🚗",
            "غسيل خارجي وداخلي وتلميع السيارة أمام العمارة أو بالجراج",
            [
                {"key": "car_model_color", "label_ar": "نوع ولون السيارة", "label_en": "Car Model & Color", "type": "text", "required": True, "placeholder": "مثال: كيا سيراتو فضي"},
                {"key": "plate_or_spot", "label_ar": "رقم اللوحة أو مكان الركنة", "label_en": "Plate / Parking Spot", "type": "text", "required": True, "placeholder": "مثال: باكية ٤ أو أمام البوابة"},
                {"key": "wash_type", "label_ar": "نوع الغسيل", "label_en": "Wash Type", "type": "select", "required": True, "options": ["غسيل خارجي وتلميع زجاج", "غسيل خارجي + تنظيف داخلي", "غسيل سريع بالماء والفوطة"]},
                {"key": "key_location", "label_ar": "مفتاح السيارة", "label_en": "Car Key", "type": "select", "required": False, "options": ["لا يحتاج مفتاح (خارجي فقط)", "المفتاح في الأمانات مع البواب", "سأسلم المفتاح وقت الحضور"]},
            ],
            7,
        ),
        (
            "luggage_moving",
            "نقل الشنط والأغراض الثقيلة",
            "Moving Luggage & Heavy Items",
            "🧳",
            "المساعدة في طلوع وتنزيل الشنط، الكراتين، والأثاث الخفيف",
            [
                {"key": "items_count", "label_ar": "عدد ونوع الأغراض", "label_en": "Items Count", "type": "text", "required": True, "placeholder": "مثال: ٣ شنط سفر كبيرة + كرتونتين"},
                {"key": "direction", "label_ar": "اتجاه النقل", "label_en": "Direction", "type": "select", "required": True, "options": ["من الشقة إلى السيارة/الشارع", "من البوابة إلى الشقة", "نقل داخل العمارة"]},
                {"key": "elevator_working", "label_ar": "هل المصعد متاح؟", "label_en": "Elevator Working?", "type": "select", "required": True, "options": ["نعم، الأسانسير شغال", "لا، النقل عبر السلم"]},
            ],
            8,
        ),
        (
            "packages",
            "استلام وتوصيل الطرود",
            "Package Receiving & Delivery",
            "📦",
            "استلام شحنات أمازون ونون وبوسطة ودفع العهدة عند الاستلام",
            [
                {"key": "courier_company", "label_ar": "شركة الشحن", "label_en": "Courier", "type": "text", "required": True, "placeholder": "مثال: أمازون / نون / بوسطة / طلبات"},
                {"key": "cod_amount", "label_ar": "مبلغ الدفع عند الاستلام (ج.م)", "label_en": "COD Amount", "type": "number", "required": False, "placeholder": "0 إذا كان مدفوعاً مسبقاً"},
                {"key": "handling_action", "label_ar": "الإجراء المطلوب", "label_en": "Action", "type": "select", "required": True, "options": ["استلام وحفظ بالأمانات", "استلام وتوصيل للشقة فوراً", "إرسال طرد مع مندوب"]},
            ],
            9,
        ),
        (
            "errands",
            "مشاوير شخصية وخدمات عامة",
            "Personal Errands",
            "🏃",
            "تخليص مشاوير قريبة، مكوجي، خياط، أو تسليم مفاتيح وأوراق",
            [
                {"key": "destination", "label_ar": "المكان أو الجهة", "label_en": "Destination", "type": "text", "required": True, "placeholder": "مثال: المكوجي أول الشارع / مكتب البريد"},
                {"key": "round_trip", "label_ar": "طبيعة المشوار", "label_en": "Errand Type", "type": "select", "required": True, "options": ["ذهاب فقط (تسليم)", "ذهاب وعودة", "استلام وإحضار للشقة"]},
            ],
            10,
        ),
        (
            "other",
            "خدمات أخرى مخصصة",
            "Other Custom Services",
            "✨",
            "أي خدمة منزلية أو مساعدة خاصة غير مدرجة في التصنيفات السابقة",
            [
                {"key": "custom_requirements", "label_ar": "متطلبات خاصة أو أدوات مطلوبة", "label_en": "Special Requirements", "type": "textarea", "required": False, "placeholder": "وضح أي تفاصيل تساعد مقدم الخدمة على التسعير الدقيق"},
            ],
            11,
        ),
    ]
    for slug, name_ar, name_en, icon, desc_ar, schema, sort_order in categories:
        conn.execute(
            """
            INSERT INTO service_categories (slug, name_ar, name_en, icon, description_ar, dynamic_schema_json, is_active, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?);
            """,
            (slug, name_ar, name_en, icon, desc_ar, json.dumps(schema, ensure_ascii=False), sort_order),
        )


def _seed_initial_data(conn: sqlite3.Connection) -> None:
    """Seed two isolated buildings, super admin, building admins, providers, residents, requests, offers, chat, payments, reviews."""
    pw_hash = hash_password("Pass@123")

    # 1. Buildings (2 separate tenants)
    conn.execute(
        """
        INSERT INTO buildings (name, address, city, district, invite_code, floors_count, units_count, building_info_json, water_pump_status, elevator_status, monthly_maintenance_fee)
        VALUES
        ('عمارة النيل الذهبية', '١٥ شارع التحرير', 'الجيزة', 'الدقي', 'NILE-15', 12, 24, '{"security":"بوابة إلكترونية 24/7","doorman_room":"الدور الأرضي"}', 'تعمل بكفاءة (ضغط ممتاز)', 'يعمل بانتظام (صيانة الثلاثاء)', 300.0),
        ('كمبوند حدائق المعادي - برج ٣', '٢٠ شارع ٩', 'القاهرة', 'المعادي', 'MAADI-20', 10, 40, '{"security":"أمن خاص وجراج","doorman_room":"المدخل الرئيسي"}', 'تعمل بكفاءة', 'يعمل بانتظام', 450.0);
        """
    )
    b1 = conn.execute("SELECT id FROM buildings WHERE invite_code = 'NILE-15';").fetchone()["id"]
    b2 = conn.execute("SELECT id FROM buildings WHERE invite_code = 'MAADI-20';").fetchone()["id"]

    # Subscriptions
    conn.execute(
        """
        INSERT INTO subscriptions (building_id, plan_code, plan_name_ar, max_residents, max_providers, features_json, monthly_price_egp, status, billing_history_json)
        VALUES
        (?, 'pro', 'الباقة الاحترافية للعمارات', 100, 20, '{"ai_assistant":true,"chat":true,"wallet":true,"analytics":true}', 499.0, 'active', '[{"date":"2026-10-01","amount":499,"status":"paid"}]'),
        (?, 'free', 'الباقة المجانية (MVP)', 50, 10, '{"ai_assistant":true,"chat":true,"wallet":true,"analytics":false}', 0.0, 'active', '[]');
        """,
        (b1, b2),
    )

    # 2. Users
    users_seed = [
        ("أحمد سامي (مدير المنصة)", "superadmin@bawab.eg", "01000000000", "super_admin", 1),
        ("الحاج مصطفى (مدير عمارة النيل)", "admin.nile@bawab.eg", "01000000099", "building_admin", 1),
        ("عم عبد السميع (البيه البواب)", "abdel.samie@bawab.eg", "01000000001", "provider", 1),
        ("الأسطى حسن (سباكة وغاز)", "hassan.tech@bawab.eg", "01000000011", "provider", 1),
        ("أستاذ أحمد زكي", "ahmed.zaki@bawab.eg", "01000000002", "resident", 1),
        ("مدام سعاد محمود", "soad@bawab.eg", "01000000003", "resident", 1),
        ("مهندس طارق علام", "tarek@bawab.eg", "01000000004", "resident", 1),
        # Building 2 isolated users
        ("أستاذ كريم فؤاد (ساكن المعادي)", "karim.maadi@bawab.eg", "01000000022", "resident", 1),
        ("عم رجب (بواب المعادي)", "ragab.maadi@bawab.eg", "01000000021", "provider", 1),
        ("مدام نادية (مدير برج المعادي)", "admin.maadi@bawab.eg", "01000000029", "building_admin", 1),
    ]
    for full_name, email, phone, role, is_ver in users_seed:
        conn.execute(
            """
            INSERT INTO users (full_name, email, phone, password_hash, role, is_verified, is_suspended)
            VALUES (?, ?, ?, ?, ?, ?, 0);
            """,
            (full_name, email, phone, pw_hash, role, is_ver),
        )

    def uid(phone: str) -> int:
        return conn.execute("SELECT id FROM users WHERE phone = ?;", (phone,)).fetchone()["id"]

    u_super = uid("01000000000")
    u_b1_admin = uid("01000000099")
    u_abdel = uid("01000000001")
    u_hassan = uid("01000000011")
    u_ahmed = uid("01000000002")
    u_soad = uid("01000000003")
    u_tarek = uid("01000000004")
    u_karim = uid("01000000022")
    u_ragab = uid("01000000021")
    u_b2_admin = uid("01000000029")

    # 3. Profiles
    profiles = [
        (u_super, "الإدارة العامة", 0, "مدير منصة البيه البواب", "[]", "available", 5.0, 0, 0, "[]"),
        (u_b1_admin, "شقة 1", 1, "رئيس اتحاد ملاك عمارة النيل الذهبية", "[]", "available", 5.0, 0, 0, "[]"),
        (u_abdel, "غرفة الحارس - الأرضي", 0, "بواب وحارس عمارة النيل الذهبية منذ ١٥ عاماً — طلبات يومية، غسيل سيارات، أمانات، وغاز.", json.dumps(["groceries", "pharmacy", "gas_cylinder", "car_wash", "luggage_moving", "packages", "errands"]), "available", 4.9, 14, 48, "[]"),
        (u_hassan, "فني معتمد", 0, "فني سباكة وتغيير أنابيب وصيانة فلاتر ومواسير خبرة ١٢ سنة.", json.dumps(["plumbing", "gas_cylinder", "electrical"]), "available", 4.8, 9, 27, "[]"),
        (u_ahmed, "شقة 12", 4, "", "[]", "available", 5.0, 0, 0, json.dumps([u_abdel])),
        (u_soad, "شقة 20", 7, "", "[]", "available", 5.0, 0, 0, json.dumps([u_abdel])),
        (u_tarek, "شقة 5", 2, "", "[]", "available", 5.0, 0, 0, json.dumps([u_abdel])),
        (u_karim, "شقة 304", 3, "", "[]", "available", 5.0, 0, 0, json.dumps([u_ragab])),
        (u_ragab, "غرفة الأمن", 0, "بواب برج ٣ - كمبوند حدائق المعادي", json.dumps(["groceries", "packages", "car_wash", "errands"]), "available", 4.7, 5, 19, "[]"),
        (u_b2_admin, "شقة 101", 1, "مدير اتحاد ملاك برج ٣ المعادي", "[]", "available", 5.0, 0, 0, "[]"),
    ]
    for p in profiles:
        conn.execute(
            """
            INSERT INTO user_profiles (
                user_id, apartment_number, floor_number, bio_experience, services_offered_json,
                availability_status, rating_avg, rating_count, completed_jobs_count, favorite_provider_ids_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            p,
        )

    # 4. Memberships (Notice Hassan serves both buildings!)
    memberships = [
        (b1, u_b1_admin, "building_admin", "شقة 1", 1, "approved"),
        (b1, u_abdel, "provider", "غرفة الحارس", 0, "approved"),
        (b1, u_hassan, "provider", "فني معتمد", 0, "approved"),
        (b1, u_ahmed, "resident", "شقة 12", 4, "approved"),
        (b1, u_soad, "resident", "شقة 20", 7, "approved"),
        (b1, u_tarek, "resident", "شقة 5", 2, "approved"),
        # Building 2
        (b2, u_b2_admin, "building_admin", "شقة 101", 1, "approved"),
        (b2, u_ragab, "provider", "غرفة الأمن", 0, "approved"),
        (b2, u_hassan, "provider", "فني معتمد", 0, "approved"),
        (b2, u_karim, "resident", "شقة 304", 3, "approved"),
    ]
    for m in memberships:
        conn.execute(
            """
            INSERT INTO building_memberships (building_id, user_id, role_in_building, apartment_number, floor_number, status)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            m,
        )

    # 5. Service Requests in Building 1 & Building 2
    # Req 1: Gas cylinder (offers_received)
    conn.execute(
        """
        INSERT INTO service_requests (
            building_id, resident_id, category_slug, title, description, dynamic_fields_json,
            apartment_number, floor_number, urgency, estimated_budget, instructions, payment_method, status
        ) VALUES (?, ?, 'gas_cylinder', 'تغيير أنبوبة البوتاجاز وفحص المنظم',
            'الأنبوبة خلصت ومحتاج حد يغيرها ويفحص جلدة المنظم النهارده.',
            '{"service_mode":"شراء/تبديل أنبوبة جديدة + تركيب","has_existing_cylinder":"نعم، عندي أنبوبة فاضية","need_regulator_check":"نعم، فحص المنظم وتغيير الجلدة"}',
            'شقة 20', 7, 'urgent', 250.0, 'رن الجرس مرة واحدة', 'cash', 'offers_received');
        """,
        (b1, u_soad),
    )
    r1 = conn.execute("SELECT last_insert_rowid() AS id;").fetchone()["id"]

    # Req 2: Groceries (in_progress with Abdel Samie)
    conn.execute(
        """
        INSERT INTO service_requests (
            building_id, resident_id, assigned_provider_id, category_slug, title, description, dynamic_fields_json,
            apartment_number, floor_number, urgency, estimated_budget, instructions, payment_method, status
        ) VALUES (?, ?, ?, 'groceries', 'طلبات السوبرماركت والفرن للفطار',
            '٢ لتر لبن جهينة كامل الدسم + ١٠ عيش بلدي سخن + كرتونة بيض أحمر',
            '{"products_list":"٢ لبن جهينة + ١٠ عيش بلدي + كرتونة بيض","preferred_brands":"جهينة","preferred_store":"سوبرماركت سعودي وفرن التحرير","allow_substitutions":"استبدال بماركة مشابهة"}',
            'شقة 12', 4, 'urgent', 240.0, 'هات العيش طازة من فرن التحرير', 'instapay', 'in_progress');
        """,
        (b1, u_ahmed, u_abdel),
    )
    r2 = conn.execute("SELECT last_insert_rowid() AS id;").fetchone()["id"]

    # Req 3: Pharmacy (confirmed_by_resident, completed & reviewed)
    conn.execute(
        """
        INSERT INTO service_requests (
            building_id, resident_id, assigned_provider_id, category_slug, title, description, dynamic_fields_json,
            apartment_number, floor_number, urgency, estimated_budget, instructions, payment_method, status
        ) VALUES (?, ?, ?, 'pharmacy', 'أدوية من صيدلية العزبي',
            'علبة بنادول إكسترا + فيتامين سي فوار + قطرة عين',
            '{"medicine_names":"بنادول إكسترا + فيتامين سي فوار + قطرة عين","has_prescription":"لا، أسماء أدوية واضحة","preferred_pharmacy":"العزبي"}',
            'شقة 5', 2, 'normal', 180.0, 'تسليم عند باب الشقة مع الفاتورة', 'instapay', 'confirmed_by_resident');
        """,
        (b1, u_tarek, u_abdel),
    )
    r3 = conn.execute("SELECT last_insert_rowid() AS id;").fetchone()["id"]

    # Req 4: Car wash (published, awaiting offers)
    conn.execute(
        """
        INSERT INTO service_requests (
            building_id, resident_id, category_slug, title, description, dynamic_fields_json,
            apartment_number, floor_number, urgency, preferred_datetime, estimated_budget, instructions, payment_method, status
        ) VALUES (?, ?, 'car_wash', 'غسيل السيارة كيا سيراتو صباحاً',
            'غسيل خارجي وتلميع الزجاج قبل الساعة ٨:٣٠ صباحاً',
            '{"car_model_color":"كيا سيراتو فضي","plate_or_spot":"باكية رقم ٤","wash_type":"غسيل خارجي وتلميع زجاج","key_location":"لا يحتاج مفتاح (خارجي فقط)"}',
            'شقة 12', 4, 'scheduled', 'غداً ٠٧:٣٠ صباحاً', 70.0, 'موجودة في باكية ٤', 'wallet', 'published');
        """,
        (b1, u_ahmed),
    )
    r4 = conn.execute("SELECT last_insert_rowid() AS id;").fetchone()["id"]

    # Req 5: Isolated Request in Building 2 (must NEVER leak to Building 1 residents/admins!)
    conn.execute(
        """
        INSERT INTO service_requests (
            building_id, resident_id, category_slug, title, description, dynamic_fields_json,
            apartment_number, floor_number, urgency, estimated_budget, instructions, payment_method, status
        ) VALUES (?, ?, 'packages', 'استلام شحنة أمازون في المعادي',
            'مندوب أمازون سيصل بعد قليل ومعه طرد مدفوع مسبقاً لشقة 304',
            '{"courier_company":"أمازون مصر","cod_amount":0,"handling_action":"استلام وحفظ بالأمانات"}',
            'شقة 304', 3, 'normal', 30.0, 'احتفظ بالطرد في غرفة الأمن', 'cash', 'published');
        """,
        (b2, u_karim),
    )
    r5 = conn.execute("SELECT last_insert_rowid() AS id;").fetchone()["id"]

    # Status history
    for req_id, old_s, new_s, actor, note in [
        (r1, None, "published", u_soad, "تم نشر طلب تغيير أنبوبة البوتاجاز"),
        (r1, "published", "offers_received", u_abdel, "تم استلام عروض أسعار من مقدمي الخدمة"),
        (r2, None, "published", u_ahmed, "تم نشر طلب السوبرماركت"),
        (r2, "published", "in_progress", u_abdel, "عم عبد السميع بدأ شراء الطلبات"),
        (r3, None, "published", u_tarek, "تم نشر طلب الصيدلية"),
        (r3, "completed_by_provider", "confirmed_by_resident", u_tarek, "تم تأكيد الاستلام ودفع الفاتورة"),
        (r4, None, "published", u_ahmed, "تم نشر طلب غسيل السيارة"),
        (r5, None, "published", u_karim, "تم نشر طلب استلام الطرد في المعادي"),
    ]:
        conn.execute(
            "INSERT INTO request_status_history (request_id, old_status, new_status, changed_by_user_id, note) VALUES (?, ?, ?, ?, ?);",
            (req_id, old_s, new_s, actor, note),
        )

    # 6. Provider Offers
    conn.execute(
        """
        INSERT INTO provider_offers (
            request_id, building_id, provider_id, service_fee, estimated_items_cost,
            total_estimated_cost, estimated_arrival_minutes, estimated_completion_text,
            availability_note, notes, cost_breakdown_json, status
        ) VALUES
        (?, ?, ?, 50.0, 200.0, 250.0, 25, 'خلال ٢٥ دقيقة', 'متاح حالياً بالعمارة',
         'هبدل الأنبوبة وأفحص الجلدة والمنظم بنفسي.',
         '[{"label":"أجرة التركيب والخدمة","amount":50},{"label":"تقدير تكلفة الأنبوبة والجلدة","amount":200}]',
         'pending'),
        (?, ?, ?, 60.0, 195.0, 255.0, 35, 'خلال ٣٥ دقيقة', 'متاح وقريب من الدقي',
         'فحص أمان كامل للمنظم والخرطوم بضمان.',
         '[{"label":"مصنعية فحص وتركيب","amount":60},{"label":"الأنبوبة والجلدة","amount":195}]',
         'pending'),
        (?, ?, ?, 25.0, 215.0, 240.0, 15, 'خلال ٢٠ دقيقة', 'في طريقي للسوبرماركت',
         'تم قبول العرض وتنفيذ الطلب',
         '[{"label":"أجرة المشوار","amount":25},{"label":"تقدير المشتريات","amount":215}]',
         'accepted'),
        (?, ?, ?, 20.0, 140.0, 160.0, 15, '١٥ دقيقة', 'متاح',
         'عرض منتهي بنجاح',
         '[{"label":"أجرة التوصيل","amount":20},{"label":"الأدوية","amount":140}]',
         'accepted');
        """,
        (r1, b1, u_abdel, r1, b1, u_hassan, r2, b1, u_abdel, r3, b1, u_abdel),
    )
    off_r2 = conn.execute("SELECT id FROM provider_offers WHERE request_id = ?;", (r2,)).fetchone()["id"]
    off_r3 = conn.execute("SELECT id FROM provider_offers WHERE request_id = ?;", (r3,)).fetchone()["id"]
    conn.execute("UPDATE service_requests SET accepted_offer_id = ? WHERE id = ?;", (off_r2, r2))
    conn.execute("UPDATE service_requests SET accepted_offer_id = ? WHERE id = ?;", (off_r3, r3))

    # 7. Conversations & Messages
    conn.execute(
        """
        INSERT INTO conversations (building_id, request_id, resident_id, provider_id)
        VALUES (?, ?, ?, ?), (?, ?, ?, ?);
        """,
        (b1, r1, u_soad, u_abdel, b1, r2, u_ahmed, u_abdel),
    )
    c1 = conn.execute("SELECT id FROM conversations WHERE request_id = ? AND provider_id = ?;", (r1, u_abdel)).fetchone()["id"]
    c2 = conn.execute("SELECT id FROM conversations WHERE request_id = ? AND provider_id = ?;", (r2, u_abdel)).fetchone()["id"]

    conn.execute(
        """
        INSERT INTO messages (conversation_id, building_id, sender_id, message_type, content, is_read)
        VALUES
        (?, ?, ?, 'offer', 'قدمت لحضرتك عرض لتغيير الأنبوبة وفحص المنظم: ٥٠ ج.م خدمة + ٢٠٠ ج.م أنبوبة.', 1),
        (?, ?, ?, 'text', 'تمام يا عم عبد السميع، هل المنظم معاه جلدة جديدة؟', 0),
        (?, ?, ?, 'text', 'صباح الخير يا عم عبد السميع، لو نزلت الفرن هاتلي العيش سخن من فضلك.', 1),
        (?, ?, ?, 'status_update', 'أنا في السوبرماركت دلوقتي وبجهز الطلبات، ١٠ دقائق وأكون عند باب الشقة.', 0);
        """,
        (c1, b1, u_abdel, c1, b1, u_soad, c2, b1, u_ahmed, c2, b1, u_abdel),
    )

    # 8. Payments & Financial Transactions
    conn.execute(
        """
        INSERT INTO payments (
            building_id, request_id, resident_id, provider_id, items_cost, service_fee, tip_amount, total_amount,
            payment_method, instapay_reference, provider_submitted_bill, resident_confirmed_bill, status, verified_by
        ) VALUES
        (?, ?, ?, ?, 140.0, 20.0, 10.0, 170.0, 'instapay', 'INSTA-984210', 1, 1, 'verified_paid', ?),
        (?, ?, ?, ?, 215.0, 25.0, 10.0, 250.0, 'instapay', '', 1, 0, 'awaiting_resident_confirm', NULL);
        """,
        (b1, r3, u_tarek, u_abdel, u_tarek, b1, r2, u_ahmed, u_abdel),
    )
    p1 = conn.execute("SELECT id FROM payments WHERE request_id = ?;", (r3,)).fetchone()["id"]
    conn.execute(
        """
        INSERT INTO financial_transactions (building_id, user_id, payment_id, request_id, tx_type, direction, amount, payment_method, status, description)
        VALUES
        (?, ?, ?, ?, 'shopping_expense', 'credit', 140.0, 'instapay', 'completed', 'سداد فاتورة صيدلية العزبي - شقة 5'),
        (?, ?, ?, ?, 'service_fee', 'credit', 20.0, 'instapay', 'completed', 'أجرة توصيل طلب صيدلية - شقة 5'),
        (?, ?, ?, ?, 'tip', 'credit', 10.0, 'instapay', 'completed', 'إكرامية إضافية لعم عبد السميع - شقة 5'),
        (?, ?, NULL, NULL, 'maintenance_fee', 'debit', 300.0, 'instapay', 'completed', 'اشتراك الصيانة الشهري - عمارة النيل الذهبية');
        """,
        (b1, u_abdel, p1, r3, b1, u_abdel, p1, r3, b1, u_abdel, p1, r3, b1, u_ahmed),
    )

    # 9. Reviews (Only for completed/confirmed request r3)
    conn.execute(
        """
        INSERT INTO reviews (building_id, request_id, resident_id, provider_id, rating, comment)
        VALUES (?, ?, ?, ?, 5, 'تسلم إيدك يا عم عبد السميع، جبت الدواء بالفاتورة في أقل من ربع ساعة!');
        """,
        (b1, r3, u_tarek, u_abdel),
    )

    # 10. Announcements (Isolated per building)
    conn.execute(
        """
        INSERT INTO announcements (building_id, author_id, title, content, priority, is_pinned)
        VALUES
        (?, ?, 'تنبيه هام: صيانة الأسانسير غداً الثلاثاء', 'سيتم إيقاف الأسانسير غداً من الساعة ١٠ صباحاً حتى ١٢ ظهراً للصيانة الدورية. لو حد محتاج طلبات تقيلة يبلغ عم عبد السميع بدري.', 'urgent', 1),
        (?, ?, 'موعد غسيل وتعقيم خزان المياه العلوي', 'يوم الجمعة القادم الساعة ٨ صباحاً سيتم تنظيف وتعقيم خزان المياه بالتعاون مع شركة متخصصة.', 'normal', 0),
        (?, ?, 'تحديث نظام بوابة الجراج ببرج ٣ المعادي', 'تم تفعيل كروت الدخول الجديدة لبوابة الجراج، يرجى مراجعة عم رجب لتسليم النسخة الإضافية.', 'important', 1);
        """,
        (b1, u_b1_admin, b1, u_abdel, b2, u_b2_admin),
    )

    # 11. Notifications
    conn.execute(
        """
        INSERT INTO notifications (building_id, user_id, title, body, notif_type, reference_type, reference_id)
        VALUES
        (?, ?, 'عروض جديدة على طلبك 🔥', 'وصلك عرضان لتغيير أنبوبة البوتاجاز بدءاً من ٢٥٠ ج.م', 'offer_received', 'service_request', ?),
        (?, ?, 'فاتورة بانتظار المراجعة 🧾', 'عم عبد السميع سجل الفاتورة النهائية لطلبات السوبرماركت (٢٥٠ ج.م)', 'bill_submitted', 'service_request', ?),
        (?, ?, 'طلب جديد في عمارة النيل الذهبية', 'طلب غسيل السيارة كيا سيراتو صباحاً - شقة 12', 'new_request', 'service_request', ?);
        """,
        (b1, u_soad, r1, b1, u_ahmed, r2, b1, u_abdel, r4),
    )

    # 12. Audit log sample
    conn.execute(
        """
        INSERT INTO audit_logs (building_id, actor_user_id, action, entity_type, entity_id, details_json)
        VALUES (?, ?, 'seed_initialized', 'building', ?, '{"invite_code":"NILE-15"}');
        """,
        (b1, u_super, b1),
    )
