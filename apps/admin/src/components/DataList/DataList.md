### **Description:**

The data list component takes an object and displays it as a table. The key is the row header and the value is the data to be displayed. This component takes two props from its parent.

<br/>

### **Props:**

| Name | Type   | Required | Description                                             |
| ---- | ------ | -------- | ------------------------------------------------------- |
| lang | string | no       | sets the language for the value. Default is set to "en" |
| list | object | yes      | the key value pairs to be displayed                     |

<br/>

### **Example:**

```jsx
const earthFacts = {
  "Equatorial Diameter": "12,756 km",
  "Polar Diameter": "12,714 km",
  Mass: "5.97 x 10^24 kg",
  Moons: 1,
  "Orbit Distance": "149,598,262 km (1 AU)",
  "Orbit Period": "365.24 days",
  "Surface Temperature": "-88 to 58 C"
};

<DataList list={earthFacts} />;
```

---

<br/>
<br/>
