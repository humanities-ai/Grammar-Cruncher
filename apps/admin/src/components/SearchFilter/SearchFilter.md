### **Description:**

The search filter component allows you to search for items and filter them down. This component takes in many props and the reducer and action handlers for this component are rather large as well. Depending on the filters you select to use will depend on which props you will need to provide. Listed below is the complete list of props organized by each filter.

<br/>

### **Actions:**
| Name | Arguments | File Location | Description |
| --- | --- | --- | --- |
| resetSearchFilter | none | src/actions/components/searchFilterActions | resets search bar, filters, recommended, and filtered list |

<br/>

### **Props (for all filter types):**

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| keyName | string | yes | the search filter will search via key vale pair. KeyName is needed to determine the key in the object to search by |
| lang | string | no | the language of the search items. Default is set to 'en' |
| list | array | yes | the list of objects to search through |
| placeholder | string | yes | placeholder for the search input |
| searchValue | string | yes | the value of the search input |
| selectedFilters | array | yes | determines which filter gets rendered. Can select any number of the following: 'AlphabeticalFilter', 'AssignmentFilter', 'ClassFilter', 'DateFilter', 'POSFilter', 'PublishedFilter', and/or 'GradeFilter' |
| toggleFilter | boolean | yes | toggles the filter view |
| updateMatchedObj | func | yes | if an exact match is found, returns the object. |
| updateSearchValue | func | yes | updates the search value for the search input as it is typed out |
| updateToggleFilter | func | yes | when the filter is toggled, this func will be invoked |

<br/>

### Props (if alphabetical filter is selected):

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| alphabeticalKey | string | yes | keyName is needed to determine the key in the object to filter by |

<br/>

### Props (if assignment filter is selected):

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| assignmentKey | string | yes | keyName is needed to determine the key in the object to filter by |

<br/>

### Props (if class filter is selected):

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| courses | array | yes | list of courses to filter by |
| selectedClassFilters | array | yes | determines which class filters get displayed. Can select any number of the following: 'course', 'module', and/or 'section |
| vocabFilter | boolean | yes | select true if search through a vocab list. |

<br/>

### Props (if date filter is selected):

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| endDateKey | string | yes | keyName is needed to determine the key in the object to filter by |
| startDateKey | string | yes | keyName is needed to determine the key in the object to filter by |

<br/>

### Props (if pos filter is selected):

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| posKey | string | yes | keyName is needed to determine the key in the object to filter by |

<br/>

### Props (if published filter is selected):

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| publishedKey | string | yes | keyName is needed to determine the key in the object to filter by |

<br/>

### Props (if grade filter is selected):

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| gradeKey | string | yes | keyName is needed to determine the key in the object to filter by |

<br/>

### **Example:**

```jsx
import ReduxWrapper from "../../utils/ReduxWrapper";

const initialState = {
  get: {
    allWords: [
      {
        pos: ["modifier"],
        id: 1,
        spelling: "dunkel"
      },
      {
        pos: ["article"],
        id: 8,
        spelling: "das"
      },
      {
        pos: ["article"],
        id: 11,
        spelling: "des"
      },
      {
        pos: ["modifier"],
        id: 13,
        spelling: "nonsense"
      }
    ]
  },
  matchedObj: {},
  searchMatch: false,
  searchValue: "",
  toggleFilter: false

};

const updateMatchedObj = (obj, bool) => {
    return setState({ 
      matchedObj: obj 
    }, () => {
      return setState({
        searchMatch: bool
      })
    })
  };

  const updateSearchValue = value => setState({ searchValue: value });

  const updateToggleFilter = value => setState({ toggleFilter: value });



<ReduxWrapper state={initialState}>
  <SearchFilter
    alphabeticalKey="spelling"
    keyName="spelling"
    lang="de"
    list={initialState.get.allWords}
    placeholder="Search dictionary for..."
    posKey="pos"
    searchValue={state.searchValue}
    selectedFilters={["AlphabeticalFilter", "POSFilter"]}
    toggleFilter={state.toggleFilter}
    updateMatchedObj={updateMatchedObj}
    updateSearchValue={updateSearchValue}
    updateToggleFilter={updateToggleFilter}
  />
</ReduxWrapper>
```

---

<br/>
<br/>