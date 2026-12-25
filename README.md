# Home Shop POS (ระบบคิดเงินร้านค้า • CSV Database)

เว็บแอปคิดเงินสินค้า (POS) ภาษาไทยที่สามารถ **เพิ่ม / ลบ / แก้ไขสินค้า**, **คิดเงิน-คำนวณเงินทอน**, **พิมพ์ใบเสร็จ**, และ **เก็บประวัติการทำรายการ** พร้อมนำเข้า/ส่งออกไฟล์ **CSV** (รองรับภาษาไทยใน Excel ด้วย UTF-8 BOM)

## การทำงาน 2 โหมดอัตโนมัติ

| โหมด | การใช้งาน | ที่เก็บข้อมูล |
|------|-----------|--------------|
| **Local Server (`node server.js`)** | รันในเครื่องผ่าน `start.bat` หรือ `node server.js` | บันทึกลงไฟล์จริงในโฟลเดอร์ `data/products.csv`, `data/transactions.csv`, `data/transaction_items.csv` |
| **GitHub Pages (Static Web)** | เปิดใช้งานผ่านลิงก์ `https://<username>.github.io/<repo>/` | เก็บในเบราว์เซอร์ (`localStorage`) + กดปุ่มดาวน์โหลด/นำเข้าไฟล์ `.csv` ได้ตามปกติ |

> หมายเหตุ: GitHub Pages รองรับเฉพาะเว็บไฟล์ static (HTML/CSS/JS) ไม่สามารถรัน Node.js server หรือเขียนไฟล์กลับไปยังเซิร์ฟเวอร์ได้ ดังนั้นระบบจะสลับเข้าโหมด `localStorage + CSV Export/Import` อัตโนมัติเมื่อเปิดบน GitHub Pages

---

## วิธีเอาขึ้น GitHub และเปิดใช้งาน GitHub Pages

### 1. สร้าง Repository ใหม่บน GitHub
1. เข้าเว็บ https://github.com/new
2. ตั้งชื่อ Repository เช่น `home-shop-pos`
3. เลือกเป็น **Public** (จำเป็นสำหรับ GitHub Pages ฟรี)
4. **ไม่ต้องติ๊ก** Add a README file / .gitignore
5. กด **Create repository** แล้วคัดลอก URL ของ repo เช่น:
   `https://github.com/<USERNAME>/home-shop-pos.git`

### 2. Push โค้ดขึ้น GitHub (ในโฟลเดอร์โปรเจกต์)
เปิด PowerShell ในโฟลเดอร์โปรเจกต์แล้วรัน:

```powershell
git branch -M main
git remote add origin https://github.com/<USERNAME>/home-shop-pos.git
git push -u origin main
```

### 3. เปิดใช้งาน GitHub Pages
1. เข้าไปที่หน้า Repository บน GitHub → เมนู **Settings**
2. เมนูซ้ายเลือก **Pages**
3. ตรงหัวข้อ **Build and deployment → Source** เลือก **GitHub Actions**
4. รอประมาณ 1–2 นาที ระบบจะ Deploy โฟลเดอร์ `public/` ให้อัตโนมัติผ่าน `.github/workflows/pages.yml`
5. กลับมาที่หน้า **Settings → Pages** จะเห็นลิงก์เว็บใช้งานจริง เช่น:
   `https://<USERNAME>.github.io/home-shop-pos/`

---

## วิธีใช้งานในเครื่อง (ผูกไฟล์ CSV โดยตรง)
ดับเบิลคลิกไฟล์ `start.bat` หรือรัน:
```powershell
node server.js
```
แล้วเปิด http://localhost:3000
