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

Updated dataset of 20 fictional citizens, including full addresses, separate street and house number fields, apartment numbers, property types, phone numbers, IDs and reasons for contacting the municipal service center.

| ID        | First Name | Last Name | City        | Full Address        | Street  | House No. | Floor | Apartment | Property Type | Phone       | סיבת הפנייה              |
| --------- | ---------- | --------- | ----------- | ------------------- | ------- | --------- | ----- | --------- | ------------- | ----------- | ------------------------ |
| 000000001 | David      | Cohen     | יקנעם עילית | האלון 12, דירה 5    | האלון   | 12        | 2     | 5         | BUILDING      | 050-0000001 | פנס רחוב לא עובד         |
| 000000002 | Moshe      | Levi      | יקנעם עילית | האלון 12, דירה 8    | האלון   | 12        | 3     | 8         | BUILDING      | 050-0000002 | פחי אשפה שלא פונו        |
| 000000003 | Daniel     | Mizrahi   | יקנעם עילית | הגפן 8              | הגפן    | 8         | 0     | —         | PRIVATE_HOUSE | 050-0000003 | נזילת מים בצינור העירוני |
| 000000004 | Noam       | Peretz    | יקנעם עילית | התמר 15, דירה 3     | התמר    | 15        | 1     | 3         | BUILDING      | 050-0000004 | רעש חריג מאתר בנייה      |
| 000000005 | Ariel      | Biton     | יקנעם עילית | התמר 15, דירה 12    | התמר    | 15        | 4     | 12        | BUILDING      | 050-0000005 | בקשה להצבת פח מחזור      |
| 000000006 | Yossi      | Azulay    | יקנעם עילית | הרימון 22           | הרימון  | 22        | 0     | —         | PRIVATE_HOUSE | 050-0000006 | עץ מסוכן שעלול לקרוס     |
| 000000007 | Eyal       | Dahan     | יקנעם עילית | הזית 7, דירה 6      | הזית    | 7         | 2     | 6         | BUILDING      | 050-0000007 | רכב נטוש בחניה ציבורית   |
| 000000008 | Amit       | Shapiro   | יקנעם עילית | הזית 7, דירה 15     | הזית    | 7         | 5     | 15        | BUILDING      | 050-0000008 | מפגע בטיחותי בגן משחקים  |
| 000000009 | Ron        | Friedman  | יקנעם עילית | הארז 19             | הארז    | 19        | 0     | —         | PRIVATE_HOUSE | 050-0000009 | הצפה בכביש               |
| 000000010 | Oren       | Malka     | יקנעם עילית | הדקל 4, דירה 2      | הדקל    | 4         | 1     | 2         | BUILDING      | 050-0000010 | בור בכביש                |
| 000000011 | Itay       | Baruch    | יקנעם עילית | הדקל 4, דירה 9      | הדקל    | 4         | 3     | 9         | BUILDING      | 050-0000011 | כלב משוטט ברחוב          |
| 000000012 | Gil        | Ohayon    | יקנעם עילית | השקד 32             | השקד    | 32        | 0     | —         | PRIVATE_HOUSE | 050-0000012 | בקשה לפינוי גזם          |
| 000000013 | Yuval      | Ben David | יקנעם עילית | הברוש 10, דירה 7    | הברוש   | 10        | 2     | 7         | BUILDING      | 050-0000013 | תקלה ברמזור              |
| 000000014 | Avi        | Katz      | יקנעם עילית | הברוש 10, דירה 23   | הברוש   | 10        | 6     | 23        | BUILDING      | 050-0000014 | חסימת מדרכה על ידי רכבים |
| 000000015 | Lior       | Gabay     | יקנעם עילית | התאנה 16            | התאנה   | 16        | 0     | —         | PRIVATE_HOUSE | 050-0000015 | חיוב ארנונה חריג         |
| 000000016 | Shai       | Mor       | יקנעם עילית | האורנים 24, דירה 14 | האורנים | 24        | 4     | 14        | BUILDING      | 050-0000016 | ריח ביוב בסביבת הבניין   |
| 000000017 | Tal        | Rosen     | יקנעם עילית | האורנים 24, דירה 27 | האורנים | 24        | 7     | 27        | BUILDING      | 050-0000017 | בקשה להוספת מעבר חצייה   |
| 000000018 | Adam       | Dayan     | יקנעם עילית | האלה 9              | האלה    | 9         | 0     | —         | PRIVATE_HOUSE | 050-0000018 | הפסקת מים ללא הודעה      |
| 000000019 | Nadav      | Ashkenazi | יקנעם עילית | הנרקיס 18, דירה 10  | הנרקיס  | 18        | 3     | 10        | BUILDING      | 050-0000019 | תלונה על ניקיון הרחוב    |
| 000000020 | Michael    | Amar      | יקנעם עילית | הנרקיס 18, דירה 18  | הנרקיס  | 18        | 5     | 18        | BUILDING      | 050-0000020 | מכסה ביוב שבור           |

## **Updated TypeScript interface**

```
type PropertyType = 'BUILDING' | 'PRIVATE_HOUSE';

interface Citizen {
  id: string;
  firstName: string;
  lastName: string;
  city: string;
  fullAddress: string;
  street: string;
  houseNumber: number;
  floor: number;
  apartmentNumber: number | null;
  propertyType: PropertyType;
  phone: string;
  callDescription: string;
}
```

## **JSON examples**

**Building resident:**

```
{
  "id": "000000001",
  "firstName": "David",
  "lastName": "Cohen",
  "city": "יקנעם עילית",
  "fullAddress": "האלון 12, דירה 5, יקנעם עילית",
  "street": "האלון",
  "houseNumber": 12,
  "floor": 2,
  "apartmentNumber": 5,
  "propertyType": "BUILDING",
  "phone": "050-0000001",
  "callDescription": "פנס רחוב לא עובד"
}
```

**Private house resident:**

```
{
  "id": "000000003",
  "firstName": "Daniel",
  "lastName": "Mizrahi",
  "city": "יקנעם עילית",
  "fullAddress": "הגפן 8, יקנעם עילית",
  "street": "הגפן",
  "houseNumber": 8,
  "floor": 0,
  "apartmentNumber": null,
  "propertyType": "PRIVATE_HOUSE",
  "phone": "050-0000003",
  "callDescription": "נזילת מים בצינור העירוני"
}
```

**Data conventions:**

- `apartmentNumber: null` for private houses.
- `floor: 0` represents ground level.
- `id` and `phone` are strings to preserve leading zeros.
- `fullAddress` should be generated automatically from the individual address fields.
- All citizens, apartment numbers, phone numbers and IDs are synthetic test data. Addresses and property types are not verified against municipal records.
