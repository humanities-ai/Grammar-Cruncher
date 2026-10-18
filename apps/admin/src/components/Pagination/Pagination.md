### **Description:**

The pagination component paginates a list into an array of items that can be navigated through. This component takes a number of props from its parent.

<br/>

### **Props:**
| Name | Type | Required | Description |
| --- | --- | --- | --- |
| handleResult | function | yes | provides an array of paginated items |
| list | array | yes | the array of items to be paginated |

<br/>

### **Example:**

```jsx
initialState = {
  items: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]
};

const handleResult = items => console.log(items);

<Pagination
  handleResult={handleResult}
  list={state.items}
/>;
```

---

<br/>
<br/>
