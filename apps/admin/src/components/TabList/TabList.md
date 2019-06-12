### **Description:**

The tab list component allows you to swap between content using the tab navigation. This component takes a number of props from its parent.

<br/>

### **Props:**
| Name | Type | Required | Description |
| --- | --- | --- | --- |
| tabHeaders | array | yes | array of string values. each value will be a tab. |

### **Example:**

```jsx

<TabList
  tabHeaders={["Tab 1", "Tab 2", "Tab 3"]}
>
  <div>Content for tab 1</div>
  <div>Content for tab 2</div>
  <div>Content for tab 3</div>
</TabList>
```

---

<br/>
<br/>
