### **Description:**

The date picker component displays a start and end date input. This component takes a number of props from its parent.

<br/>

### ** Props:**

| Name             | Type           | Required | Description                                |
| ---------------- | -------------- | -------- | ------------------------------------------ |
| controlEndDate   | function       | yes      | function will receive a moment date object |
| controlStartDate | function       | yes      | function will receive a moment date object |
| endDate          | object or null | no      | expect either null or a moment date object |
| startDate        | object or null | no      | expect either null or a moment date object |

<br/>

### **Example:**

```jsx
import "react-dates/initialize";

initialState = {
  endDate: null,
  startDate: null
};

<DatePicker
  endDate={state.endDate}
  startDate={state.startDate}
  controlEndDate={date => setState({ endDate: date })}
  controlStartDate={date => setState({ startDate: date })}
/>;
```

---

<br/>
<br/>
