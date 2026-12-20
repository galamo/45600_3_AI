# Ex

1. Full System to manage City information
2. Citizens complains
3. Build a full system that shows this data in web ui
4. Client + server which control the operations
5. close/open ticket
6. Another UI - that function like voice agent
7. customer will click Start conversation,
8. the agent will check New/Existing
9. if existing - ask for phone number, then list all the relevant requests
10. if new - ask for details - all the details, then save the request in the DB and return to the user number of request

Add a new parameter `callDescription` (סיבת הפנייה), representing the citizen's reason for contacting the municipal service center (מוקד 106).

| ID        | First Name | Last Name | סיבת הפנייה (callDescription)      |
| --------- | ---------- | --------- | ---------------------------------- |
| 000000001 | David      | Cohen     | פנס רחוב לא עובד בכניסה לבניין     |
| 000000002 | Moshe      | Levi      | פחי אשפה מלאים שלא פונו מספר ימים  |
| 000000003 | Daniel     | Mizrahi   | נזילת מים בצינור העירוני מול הבית  |
| 000000004 | Noam       | Peretz    | רעש חריג מאתר בנייה סמוך           |
| 000000005 | Ariel      | Biton     | בקשה להצבת פח מחזור נוסף           |
| 000000006 | Yossi      | Azulay    | עץ מסוכן שעלול לקרוס על הכביש      |
| 000000007 | Eyal       | Dahan     | רכב נטוש בחניה ציבורית             |
| 000000008 | Amit       | Shapiro   | מפגע בטיחותי במתקני גן המשחקים     |
| 000000009 | Ron        | Friedman  | הצפה בכביש בעקבות הגשמים           |
| 000000010 | Oren       | Malka     | בור בכביש המסכן את הנהגים          |
| 000000011 | Itay       | Baruch    | כלב משוטט ללא בעלים ברחוב          |
| 000000012 | Gil        | Ohayon    | בקשה לפינוי גזם ופסולת גדולה       |
| 000000013 | Yuval      | Ben David | תקלה ברמזור בצומת מרכזי            |
| 000000014 | Avi        | Katz      | חסימת מדרכה על ידי רכבים חונים     |
| 000000015 | Lior       | Gabay     | בירור בנוגע לחיוב ארנונה חריג      |
| 000000016 | Shai       | Mor       | ריח ביוב חזק בסביבת הבניין         |
| 000000017 | Tal        | Rosen     | בקשה להוספת מעבר חצייה ליד בית ספר |
| 000000018 | Adam       | Dayan     | הפסקת מים ללא הודעה מוקדמת         |
| 000000019 | Nadav      | Ashkenazi | תלונה על ניקיון הרחוב והמדרכות     |
| 000000020 | Michael    | Amar      | דיווח על מכסה ביוב שבור במדרכה     |

### **Updated TypeScript model**

```
type PropertyType = 'BUILDING' | 'PRIVATE_HOUSE';

interface Citizen {
  id: string;
  firstName: string;
  lastName: string;
  city: string;
  street: string;
  houseNumber: number;
  floor: number;
  apartmentNumber?: number;
  propertyType: PropertyType;
  phone: string;
  callDescription: string;
}
```

### **Recommended additional parameters for a Smart City system**

| Parameter               | Description                        |
| ----------------------- | ---------------------------------- |
| `callId`                | מזהה פנייה ייחודי                  |
| `callDescription`       | תיאור וסיבת הפנייה                 |
| `category`              | קטגוריית הפנייה                    |
| `department`            | המחלקה האחראית לטיפול              |
| `priority`              | רמת דחיפות                         |
| `status`                | סטטוס הטיפול                       |
| `createdAt`             | מועד פתיחת הפנייה                  |
| `resolvedAt`            | מועד סיום הטיפול                   |
| `latitude`              | קו רוחב של המפגע                   |
| `longitude`             | קו אורך של המפגע                   |
| `resolutionDescription` | תיאור אופן הטיפול                  |
| `attachments`           | תמונות ומסמכים                     |
| `sentiment`             | סנטימנט הפונה                      |
| `source`                | ערוץ הפנייה – טלפון, WhatsApp, אתר |

**Architecture recommendation:** In a production system, separate `Citizen` and `ServiceRequest` into two entities with a one-to-many relationship, allowing each citizen to submit multiple service requests.

The call descriptions above are fictional examples covering different municipal departments and service scenarios.
